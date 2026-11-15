import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { CloneOptions, ProjectPackageCloneService } from '../../projects/project-package-clone.service';
import { WeddingSyncService } from '../../projects/wedding-sync.service';
import { buildPackageContentsSnapshot } from '../../projects/package-contents-snapshot.util';
import { packagePaymentSelection } from '../../../finance/shared/agreed-payment-terms';
import { InquiryWizardEstimateService } from '../../inquiry-wizard/services/inquiry-wizard-estimate.service';
import { InquiryScheduleSnapshotService } from './inquiry-schedule-snapshot.service';

/**
 * InquiryPackageService
 *
 * Manages package assignment and swapping for an inquiry.
 */
@Injectable()
export class InquiryPackageService {
    private readonly logger = new Logger(InquiryPackageService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly packageCloneService: ProjectPackageCloneService,
        private readonly snapshotService: InquiryScheduleSnapshotService,
        private readonly weddingSync: WeddingSyncService,
        @Inject(forwardRef(() => InquiryWizardEstimateService))
        private readonly estimates: InquiryWizardEstimateService,
    ) {}

    /**
     * Handle package selection change on an inquiry.
     * If swapping, stashes user-entered data and restores after re-cloning.
     */
    async handlePackageSelection(inquiryId: number, newPackageId: number | null, brandId: number) {
        const inquiry = await this.prisma.inquiries.findUnique({
            where: { id: inquiryId },
            select: { source_package_id: true },
        });
        const hadPrevious = !!inquiry?.source_package_id;

        const context = newPackageId
            ? await this.packageCloneService.contextForInquiry(inquiryId)
            : undefined;

        if (newPackageId && hadPrevious) {
            const swapResult = await this.prisma.$transaction(async (tx) => {
                const stash = await this.snapshotService.stashUserData(inquiryId, tx);
                await this.snapshotService.deleteInquiryScheduleSnapshot(inquiryId, tx);
                await this._clonePackageToInquiry(inquiryId, newPackageId, tx, context);
                return this.snapshotService.restoreUserData(inquiryId, stash, tx);
            });
            this.logger.log(
                `Swapped package → ${newPackageId} for inquiry ${inquiryId}. ` +
                `Restored: ${swapResult.subjects.restored} subjects, ${swapResult.locations.restored} locations, ${swapResult.crew.restored} crew`,
            );
            await this._syncPrimaryEstimateTitle(inquiryId, newPackageId);
            await this._stampWeddingDay(inquiryId);
            const paymentTerms = await this._copyPackagePaymentDefault(inquiryId, newPackageId);
            await this._ensureDraftEstimate(inquiryId);
            if (paymentTerms.applyToDraft) await this.estimates.applyDraftPaymentTerms(inquiryId);
        } else if (newPackageId) {
            await this.prisma.$transaction(async (tx) => {
                await this.snapshotService.deleteInquiryScheduleSnapshot(inquiryId, tx);
                await this._clonePackageToInquiry(inquiryId, newPackageId, tx, context);
            });
            this.logger.log(`Cloned package ${newPackageId} → inquiry ${inquiryId}`);
            await this._syncPrimaryEstimateTitle(inquiryId, newPackageId);
            await this._stampWeddingDay(inquiryId);
            const paymentTerms = await this._copyPackagePaymentDefault(inquiryId, newPackageId);
            await this._ensureDraftEstimate(inquiryId);
            if (paymentTerms.applyToDraft) await this.estimates.applyDraftPaymentTerms(inquiryId);
        } else {
            await this.prisma.$transaction(async (tx) => {
                await this.snapshotService.deleteInquiryScheduleSnapshot(inquiryId, tx);
                await tx.inquiries.update({
                    where: { id: inquiryId },
                    data: { source_package_id: null, package_contents_snapshot: Prisma.JsonNull },
                });
            });
            this.logger.log(`Cleared schedule snapshot for inquiry ${inquiryId}`);
        }
    }

    /** A missing estimate is created. A Draft is rebuilt from the package. Sent and Accepted stay. */
    private async _ensureDraftEstimate(inquiryId: number) {
        try {
            await this.estimates.syncDraftEstimate(inquiryId);
        } catch (error) {
            this.logger.warn(
                `Draft estimate was not created for inquiry ${inquiryId}: ${error instanceof Error ? error.message : error}`,
            );
        }
    }

    private async _stampWeddingDay(inquiryId: number) {
        try {
            await this.weddingSync.stampSchedule(inquiryId);
        } catch (error) {
            this.logger.warn(
                `Wedding day stamp failed for inquiry ${inquiryId}: ${error instanceof Error ? error.message : error}`,
            );
        }
    }

    private async _clonePackageToInquiry(
        inquiryId: number,
        newPackageId: number,
        tx: Prisma.TransactionClient,
        context?: CloneOptions,
    ) {
        const pkg = await tx.service_packages.findUnique({
            where: { id: newPackageId },
            select: {
                id: true,
                name: true,
                currency: true,
                contents: true,
                source_day_blueprint_id: true,
                source_day_blueprint_version_id: true,
                payment_schedule_template_id: true,
                source_day_blueprint: { select: { id: true, key: true, display_name: true } },
                source_day_blueprint_version: { select: { id: true, version_number: true } },
            },
        });
        const packageContentsSnapshot = buildPackageContentsSnapshot(pkg);
        await tx.inquiries.update({
            where: { id: inquiryId },
            data: { source_package_id: newPackageId, package_contents_snapshot: packageContentsSnapshot ?? Prisma.JsonNull },
        });
        await this.packageCloneService.clonePackageToInquiry(inquiryId, newPackageId, tx, context);
    }

    /** Copy the package's payment default onto an unsigned inquiry. A signed booking keeps its agreed template. */
    private async _copyPackagePaymentDefault(inquiryId: number, packageId: number) {
        const [pkg, inquiry, signedCount] = await Promise.all([
            this.prisma.service_packages.findUnique({
                where: { id: packageId },
                select: { payment_schedule_template_id: true },
            }),
            this.prisma.inquiries.findUnique({
                where: { id: inquiryId },
                select: { preferred_payment_schedule_template_id: true },
            }),
            this.prisma.contracts.count({ where: { inquiry_id: inquiryId, status: 'Signed' } }),
        ]);
        const decision = packagePaymentSelection({
            signed: signedCount > 0,
            packageTemplateId: pkg?.payment_schedule_template_id ?? null,
            currentTemplateId: inquiry?.preferred_payment_schedule_template_id ?? null,
        });
        if (decision.nextTemplateId !== (inquiry?.preferred_payment_schedule_template_id ?? null)) {
            await this.prisma.inquiries.update({
                where: { id: inquiryId },
                data: { preferred_payment_schedule_template_id: decision.nextTemplateId },
            });
        }
        return decision;
    }

    private async _syncPrimaryEstimateTitle(inquiryId: number, packageId: number) {
        const pkg = await this.prisma.service_packages.findUnique({ where: { id: packageId }, select: { name: true } });
        if (!pkg?.name) return;
        const primaryEstimate = await this.prisma.estimates.findFirst({ where: { inquiry_id: inquiryId, is_primary: true }, select: { id: true, title: true } });
        if (!primaryEstimate || primaryEstimate.title === pkg.name) return;
        await this.prisma.estimates.update({ where: { id: primaryEstimate.id }, data: { title: pkg.name } });
        this.logger.log(`Updated primary estimate ${primaryEstimate.id} title → "${pkg.name}"`);
    }
}
