import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { $Enums } from '@prisma/client';
import { CreateInquiryDto, UpdateInquiryDto } from '../dto/inquiries.dto';
import { InquiryTasksService } from '../../tasks/inquiry/services/inquiry-tasks.service';
import { InquiryPackageService } from './inquiry-package.service';
import { WeddingSyncService } from '../../projects/wedding-sync.service';
import { AccountBrandMismatchError, AccountNotAvailableError, AccountSelectionRequiredError } from '../../clients/account-choice';
import { EventDateRejectedError, resolveInquiryEventDate } from '../event-date';
import { ensureClientForInquiry, previewAccountChoice } from '../../clients/ensure-client';

/**
 * InquiryCrudService
 *
 * Core write operations: create, update, remove, and send-welcome-pack.
 */
@Injectable()
export class InquiryCrudService {
    private readonly logger = new Logger(InquiryCrudService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly inquiryTasksService: InquiryTasksService,
        private readonly packageService: InquiryPackageService,
        private readonly weddingSync: WeddingSyncService,
    ) {}

    async create(
        createInquiryDto: CreateInquiryDto,
        brandId: number,
        options?: { attachAccount?: boolean; reuseContact?: boolean; clientId?: number },
    ) {
        const { first_name, last_name, email, phone_number, ...inquiryData } = createInquiryDto;

        const existingContact = await this.prisma.contacts.findUnique({
            where: { email },
            select: { id: true, brand_id: true },
        });
        if (existingContact?.brand_id != null && existingContact.brand_id !== brandId) {
            throw new ConflictException({
                message: 'This contact belongs to another brand.',
                code: 'ACCOUNT_BRAND_MISMATCH',
            });
        }

        const contact = options?.reuseContact && existingContact
            ? existingContact
            : await this.prisma.contacts.upsert({
                where: { email },
                update: {
                    first_name,
                    last_name,
                    phone_number,
                    ...(existingContact?.brand_id == null ? { brand_id: brandId } : {}),
                },
                create: { first_name, last_name, email, phone_number, type: $Enums.contacts_type.Client_Lead, brand_id: brandId },
            });

        if (options?.attachAccount !== false) {
            try {
                await previewAccountChoice(this.prisma, { contactId: contact.id, brandId, clientId: options?.clientId });
            } catch (err) {
                if (err instanceof AccountSelectionRequiredError || err instanceof AccountBrandMismatchError || err instanceof AccountNotAvailableError) {
                    throw new ConflictException({
                        message: err.message,
                        code: err.code,
                        ...('accounts' in err ? { accounts: err.accounts } : {}),
                    });
                }
                throw err;
            }
        }

        let eventDate;
        try {
            eventDate = resolveInquiryEventDate({
                dateState: inquiryData.date_state,
                exactDate: inquiryData.wedding_date,
                timeframe: inquiryData.event_timeframe,
                source: inquiryData.allow_historical_date === false ? 'public' : 'studio',
                allowHistorical: inquiryData.allow_historical_date !== false,
            });
        } catch (error) {
            if (error instanceof EventDateRejectedError) {
                throw new BadRequestException({ message: error.message, code: error.code });
            }
            throw error;
        }

        const inquiry = await this.prisma.inquiries.create({
            data: {
                contact_id: contact.id,
                wedding_date: eventDate.wedding_date ? new Date(eventDate.wedding_date) : null,
                date_state: eventDate.date_state,
                event_timeframe: eventDate.event_timeframe,
                status: inquiryData.status,
                notes: inquiryData.notes,
                guest_count: inquiryData.guest_count,
                lead_source: inquiryData.lead_source,
                lead_source_details: inquiryData.lead_source_details,
                selected_package_id: inquiryData.selected_package_id ?? null,
                preferred_payment_schedule_template_id: inquiryData.preferred_payment_schedule_template_id ?? null,
                event_category: inquiryData.event_category ?? null,
                portal_token: randomUUID(),
            },
            include: { contact: { select: { first_name: true, last_name: true, email: true, phone_number: true } } },
        });

        if (options?.attachAccount !== false) {
            try {
                await ensureClientForInquiry(this.prisma, { contactId: contact.id, inquiryId: inquiry.id, brandId, clientId: options?.clientId });
            } catch (err) {
            if (err instanceof AccountSelectionRequiredError) {
                throw new ConflictException({
                    message: err.message,
                    code: err.code,
                    accounts: err.accounts,
                });
            }
            if (err instanceof AccountBrandMismatchError || err instanceof AccountNotAvailableError) {
                throw new ConflictException({ message: err.message, code: err.code });
            }
            this.logger.warn(`Failed to ensure customer for inquiry ${inquiry.id}: ${err}`);
            }
        }

        try {
            await this.inquiryTasksService.generateForInquiry(inquiry.id, brandId);
        } catch (err) {
            this.logger.warn(`Failed to auto-generate inquiry tasks for inquiry ${inquiry.id}: ${err}`);
        }

        const warnings: string[] = [];

        let selectedPackageId = inquiry.selected_package_id;

        if (inquiryData.selected_package_id) {
            try {
                await this.packageService.handlePackageSelection(inquiry.id, inquiryData.selected_package_id, brandId);
            } catch (err) {
                const message = `Failed to create package snapshot for inquiry ${inquiry.id}`;
                this.logger.error(message, err instanceof Error ? err.stack : String(err));
                warnings.push(`${message}. The inquiry was created without a package assignment.`);
                await this.prisma.inquiries.update({
                    where: { id: inquiry.id },
                    data: { selected_package_id: null },
                });
                selectedPackageId = null;
            }
        }

        return { id: inquiry.id, status: inquiry.status, wedding_date: inquiry.wedding_date, notes: inquiry.notes, lead_source: inquiry.lead_source, lead_source_details: inquiry.lead_source_details, first_name: inquiry.contact.first_name, last_name: inquiry.contact.last_name, email: inquiry.contact.email, phone_number: inquiry.contact.phone_number, selected_package_id: selectedPackageId, ...(warnings.length > 0 && { warnings }) };
    }

    async update(id: number, updateInquiryDto: UpdateInquiryDto, brandId: number) {
        const { first_name, last_name, email, phone_number, ...inquiryData } = updateInquiryDto;

        const existingInquiry = await this.prisma.inquiries.findFirst({
            where: { id, contact: { brand_id: brandId } },
            include: { contact: true },
        });
        if (!existingInquiry) throw new NotFoundException(`Inquiry with ID ${id} not found`);
        // Booked inquiries stay editable for the payment schedule only.
        if (existingInquiry.archived_at) {
            if (inquiryData.preferred_payment_schedule_template_id === undefined) {
                throw new NotFoundException(`Inquiry with ID ${id} not found`);
            }
            const updatedInquiry = await this.prisma.inquiries.update({
                where: { id },
                data: { preferred_payment_schedule_template_id: inquiryData.preferred_payment_schedule_template_id },
                include: { contact: { select: { first_name: true, last_name: true, email: true, phone_number: true } } },
            });
            return { id: updatedInquiry.id, status: updatedInquiry.status, wedding_date: updatedInquiry.wedding_date, notes: updatedInquiry.notes, lead_source: updatedInquiry.lead_source, lead_source_details: updatedInquiry.lead_source_details, selected_package_id: updatedInquiry.selected_package_id, preferred_payment_schedule_template_id: updatedInquiry.preferred_payment_schedule_template_id, first_name: updatedInquiry.contact.first_name, last_name: updatedInquiry.contact.last_name, email: updatedInquiry.contact.email, phone_number: updatedInquiry.contact.phone_number };
        }

        const packageChanging = inquiryData.selected_package_id !== undefined && inquiryData.selected_package_id !== existingInquiry.selected_package_id;

        if (packageChanging && inquiryData.selected_package_id != null) {
            const pkg = await this.prisma.service_packages.findFirst({
                where: { id: inquiryData.selected_package_id, brand_id: brandId },
                select: { id: true },
            });
            if (!pkg) {
                throw new NotFoundException(`Package with ID ${inquiryData.selected_package_id} not found`);
            }
        }

        if (first_name || last_name || email || phone_number) {
            if (email && email !== existingInquiry.contact.email) {
                const duplicate = await this.prisma.contacts.findUnique({ where: { email }, select: { id: true } });
                if (duplicate && duplicate.id !== existingInquiry.contact_id) {
                    throw new ConflictException('A contact with this email already exists');
                }
            }
            await this.prisma.contacts.update({
                where: { id: existingInquiry.contact_id },
                data: { ...(first_name && { first_name }), ...(last_name && { last_name }), ...(email && { email }), ...(phone_number && { phone_number }) },
            });
        }

        const updatedInquiry = await this.prisma.inquiries.update({
            where: { id },
            data: {
                ...(inquiryData.date_state === 'Approximate' || inquiryData.date_state === 'Unknown'
                    ? { wedding_date: null, date_state: inquiryData.date_state }
                    : inquiryData.wedding_date
                        ? { wedding_date: new Date(inquiryData.wedding_date), date_state: 'Exact' as const }
                        : {}),
                ...(inquiryData.event_timeframe !== undefined && { event_timeframe: inquiryData.event_timeframe }),
                ...(inquiryData.status && { status: inquiryData.status }),
                ...(inquiryData.notes !== undefined && { notes: inquiryData.notes }),
                ...(inquiryData.lead_source !== undefined && { lead_source: inquiryData.lead_source }),
                ...(inquiryData.lead_source_details !== undefined && { lead_source_details: inquiryData.lead_source_details }),
                ...(inquiryData.selected_package_id !== undefined && { selected_package_id: inquiryData.selected_package_id }),
                ...(inquiryData.preferred_payment_schedule_template_id !== undefined && { preferred_payment_schedule_template_id: inquiryData.preferred_payment_schedule_template_id }),
                ...(inquiryData.event_category !== undefined && { event_category: inquiryData.event_category }),
            },
            include: { contact: { select: { first_name: true, last_name: true, email: true, phone_number: true } } },
        });

        const warnings: string[] = [];
        let selectedPackageId = updatedInquiry.selected_package_id;

        if (packageChanging) {
            try {
                await this.packageService.handlePackageSelection(id, inquiryData.selected_package_id ?? null, brandId);
            } catch (error) {
                const message = `Failed to handle package selection change for inquiry ${id}`;
                this.logger.error(message, error instanceof Error ? error.stack : error);
                warnings.push(`${message}. Package selection was reverted to keep the schedule in sync.`);
                const reverted = await this.prisma.inquiries.update({
                    where: { id },
                    data: { selected_package_id: existingInquiry.selected_package_id },
                    include: { contact: { select: { first_name: true, last_name: true, email: true, phone_number: true } } },
                });
                selectedPackageId = reverted.selected_package_id;
            }
        }

        await this.inquiryTasksService.syncReviewInquiryAutoSubtasks(id);

        if (inquiryData.status && inquiryData.status !== existingInquiry.status && inquiryData.status === 'Booked') {
            await this.weddingSync.syncFromInquiry(id);
        }

        return { id: updatedInquiry.id, status: updatedInquiry.status, wedding_date: updatedInquiry.wedding_date, notes: updatedInquiry.notes, lead_source: updatedInquiry.lead_source, lead_source_details: updatedInquiry.lead_source_details, selected_package_id: selectedPackageId, preferred_payment_schedule_template_id: updatedInquiry.preferred_payment_schedule_template_id, first_name: updatedInquiry.contact.first_name, last_name: updatedInquiry.contact.last_name, email: updatedInquiry.contact.email, phone_number: updatedInquiry.contact.phone_number, ...(warnings.length > 0 && { warnings }) };
    }

    async remove(id: number, brandId: number) {
        const existingInquiry = await this.prisma.inquiries.findFirst({ where: { id, archived_at: null, contact: { brand_id: brandId } } });
        if (!existingInquiry) throw new NotFoundException(`Inquiry with ID ${id} not found`);

        await this.prisma.$transaction(async (tx) => {
            await tx.inquiry_tasks.deleteMany({ where: { inquiry_id: id } });
            await tx.inquiries.update({ where: { id }, data: { archived_at: new Date() } });
        });
        return { message: 'Inquiry deleted successfully' };
    }

}
