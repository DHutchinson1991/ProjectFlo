import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { EstimatesService } from '../../../finance/estimates/estimates.service';
import { EstimateLifecycleService } from '../../../finance/estimates/services/estimate-lifecycle.service';
import { PaymentSchedulesService } from '../../../finance/payment-schedules/payment-schedules.service';
import { Decimal } from '@prisma/client/runtime/library';
import { buildOfferEstimateLines } from '@projectflo/shared';
import { PricingService } from '../../../catalog/pricing/pricing.service';
import { AutoEstimateItem } from './estimate-item-builders';

@Injectable()
export class InquiryWizardEstimateService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly estimatesService: EstimatesService,
        private readonly estimateLifecycle: EstimateLifecycleService,
        private readonly pricingService: PricingService,
        private readonly paymentSchedulesService: PaymentSchedulesService,
    ) {}

    /** Create a draft, or rebuild the primary draft from the package just chosen. */
    async syncDraftEstimate(inquiryId: number): Promise<void> {
        const rows = await this.prisma.estimates.findMany({
            where: { inquiry_id: inquiryId },
            orderBy: [{ is_primary: 'desc' }, { id: 'desc' }],
            select: { id: true, status: true, is_primary: true },
        });
        if (rows.length === 0) {
            await this.autoCreateDraftEstimate(inquiryId);
            return;
        }
        const primary = rows.find((row) => row.is_primary) ?? rows[0];
        if (primary.status !== 'Draft') return;
        await this.estimateLifecycle.refreshItems(inquiryId, primary.id);
    }

    async autoCreateDraftEstimate(inquiryId: number): Promise<void> {
        try {
            const existingCount = await this.prisma.estimates.count({ where: { inquiry_id: inquiryId } });
            if (existingCount > 0) return;

            const inquiry = await this.prisma.inquiries.findUnique({
                where: { id: inquiryId },
                select: {
                    wedding_date: true,
                    preferred_payment_schedule_template_id: true,
                    selected_package: { select: { id: true, name: true, currency: true } },
                    contact: { select: { brand: { select: { id: true, default_tax_rate: true, default_payment_method: true } } } },
                },
            });
            if (!inquiry?.selected_package) return;

            const pkg = inquiry.selected_package;
            const brand = inquiry.contact?.brand;
            if (!brand?.id) return;

            const today = new Date();
            const expiry = new Date(today);
            expiry.setDate(today.getDate() + 30);

            const items = await this.buildAutoEstimateItems(inquiryId, pkg.id, brand.id);
            const estimateItems = items.length > 0 ? items : [];
            if (estimateItems.length === 0) return;

            const estimate = await this.estimatesService.create(inquiryId, {
                estimate_number: `AUTO-${inquiryId}-${Date.now()}`,
                title: pkg.name,
                issue_date: today.toISOString(),
                expiry_date: expiry.toISOString(),
                is_primary: true,
                tax_rate: Number(brand.default_tax_rate ?? 0),
                payment_method: brand.default_payment_method ?? 'Bank Transfer',
                items: estimateItems,
            });

            await this.applyPaymentSchedule(inquiry, estimate, brand.id, today);
        } catch (err) {
            console.error(`Auto-estimate creation failed for inquiry ${inquiryId}:`, err);
        }
    }

    /** Apply the inquiry's chosen schedule to its Draft estimate. Signed bookings are left as agreed. */
    async applyDraftPaymentTerms(inquiryId: number): Promise<void> {
        const signed = await this.prisma.contracts.count({
            where: { inquiry_id: inquiryId, status: 'Signed' },
        });
        if (signed > 0) return;

        const inquiry = await this.prisma.inquiries.findUnique({
            where: { id: inquiryId },
            select: {
                wedding_date: true,
                preferred_payment_schedule_template_id: true,
                contact: { select: { brand: { select: { id: true } } } },
            },
        });
        const brandId = inquiry?.contact?.brand?.id;
        if (!inquiry || !brandId) return;

        const estimate = await this.prisma.estimates.findFirst({
            where: { inquiry_id: inquiryId, is_primary: true, status: 'Draft' },
            orderBy: { id: 'desc' },
            select: { id: true, total_amount: true },
        });
        if (!estimate) return;

        await this.applyPaymentSchedule(inquiry, estimate, brandId, new Date());
    }

    private async applyPaymentSchedule(
        inquiry: { wedding_date: Date | null; preferred_payment_schedule_template_id: number | null },
        estimate: { id: number | bigint; total_amount: number | Decimal | null },
        brandId: number,
        today: Date,
    ): Promise<void> {
        let scheduleTemplate = inquiry.preferred_payment_schedule_template_id
            ? await this.prisma.payment_schedule_templates.findUnique({
                where: { id: inquiry.preferred_payment_schedule_template_id },
                include: { rules: { orderBy: { order_index: 'asc' } } },
            })
            : null;
        if (!scheduleTemplate) {
            scheduleTemplate = await this.paymentSchedulesService.getDefaultTemplate(brandId);
        }
        if (scheduleTemplate && inquiry.wedding_date) {
            await this.paymentSchedulesService.applyToEstimate(Number(estimate.id), {
                template_id: scheduleTemplate.id,
                booking_date: today.toISOString().split('T')[0],
                event_date: inquiry.wedding_date.toISOString().split('T')[0],
                total_amount: Number(estimate.total_amount ?? 0),
            });
        }
    }

    private async buildAutoEstimateItems(
        _inquiryId: number,
        packageId: number,
        brandId: number,
    ): Promise<AutoEstimateItem[]> {
        const price = await this.pricingService.estimatePackagePriceForSystem(packageId, brandId);
        return buildOfferEstimateLines({
            crewCost: price.summary.crewCost,
            equipmentCost: price.summary.equipmentCost,
            taskCost: price.summary.taskCost,
            deliverables: price.deliverables.items,
        }).map((line) => ({
            description: line.description,
            category: line.description,
            quantity: line.quantity,
            unit: 'Qty',
            unit_price: line.unit_price,
        }));
    }
}
