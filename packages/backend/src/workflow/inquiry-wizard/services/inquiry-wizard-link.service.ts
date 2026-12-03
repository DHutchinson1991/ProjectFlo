import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma, $Enums } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { InquiryCrudService } from '../../inquiries/services/inquiry-crud.service';
import { InquiryPackageService } from '../../inquiries/services/inquiry-package.service';
import { CreateInquiryDto } from '../../inquiries/dto/inquiries.dto';
import { InquiryTasksService } from '../../tasks/inquiry/services/inquiry-tasks.service';
import { InquiryWizardPrefillService } from './inquiry-wizard-prefill.service';
import { CreateInquiryWizardSubmissionDto } from '../dto/create-inquiry-wizard-submission.dto';
import { EventDateRejectedError, resolveInquiryEventDate } from '../../inquiries/event-date';
import { classifyPublicEmail, studioMatchNote } from './public-email-match';
import { notesFromWizard } from '../../inquiries/wizard-response-facts';

function cataloguePackageId(value: unknown): number | undefined {
    const id = typeof value === 'number' ? value : Number(value);
    return Number.isInteger(id) && id > 0 ? id : undefined;
}

@Injectable()
export class InquiryWizardLinkService {
    private readonly logger = new Logger(InquiryWizardLinkService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly inquiryCrudService: InquiryCrudService,
        private readonly inquiryPackageService: InquiryPackageService,
        private readonly inquiryTasksService: InquiryTasksService,
        private readonly prefillService: InquiryWizardPrefillService,
    ) {}

    async linkToExistingInquiry(
        payload: CreateInquiryWizardSubmissionDto,
        brandId: number,
    ): Promise<{ inquiryId: number; contactId?: number }> {
        const responses = payload.responses || {};
        const existingInquiry = await this.prisma.inquiries.findUnique({
            where: { id: payload.inquiry_id },
            include: { contact: { select: { id: true, first_name: true, last_name: true, email: true, phone_number: true } } },
        });
        const contactId = existingInquiry?.contact_id ?? undefined;
        const inquiryUpdate: Record<string, unknown> = {};

        // The New Inquiry button stores today as a placeholder. The wizard answer replaces it,
        // including when the customer says the date is unknown.
        const hasDateAnswer = typeof responses['date_state'] === 'string'
            || typeof responses['wedding_date'] === 'string'
            || typeof responses['wedding_date_approx'] === 'string';
        if (hasDateAnswer) {
            const timeframe = typeof responses['wedding_date_approx'] === 'string' ? responses['wedding_date_approx'] : null;
            try {
                const eventDate = resolveInquiryEventDate({
                    dateState: typeof responses['date_state'] === 'string' ? responses['date_state'] : null,
                    exactDate: typeof responses['wedding_date'] === 'string' ? responses['wedding_date'] : null,
                    timeframe,
                    previousTimeframe: existingInquiry?.event_timeframe,
                    source: 'studio',
                    allowHistorical: true,
                });
                inquiryUpdate.date_state = eventDate.date_state;
                inquiryUpdate.wedding_date = eventDate.wedding_date ? new Date(eventDate.wedding_date) : null;
                inquiryUpdate.event_timeframe = eventDate.event_timeframe;
            } catch (error) {
                if (error instanceof EventDateRejectedError) {
                    throw new BadRequestException({ message: error.message, code: error.code });
                }
                throw error;
            }
        }
        if (!existingInquiry?.guest_count && responses['guest_count'])
            inquiryUpdate.guest_count = responses['guest_count'] as string;
        const notesValue = (responses['special_requests'] || responses['notes']) as string | undefined;
        if (!existingInquiry?.notes && notesValue)
            inquiryUpdate.notes = notesValue;
        if (!existingInquiry?.lead_source && responses['lead_source'])
            inquiryUpdate.lead_source = responses['lead_source'] as string;
        inquiryUpdate.lead_source_details = JSON.stringify(responses);

        const pkgIdFromPayload = payload.selected_package_id;
        const pkgIdFromResponses = responses['selected_package'] ? Number(responses['selected_package']) : null;
        const resolvedPkgId = (pkgIdFromPayload && !isNaN(pkgIdFromPayload)) ? pkgIdFromPayload
            : (pkgIdFromResponses && !isNaN(pkgIdFromResponses) ? pkgIdFromResponses : null);
        if (resolvedPkgId && !existingInquiry?.selected_package_id)
            inquiryUpdate.selected_package_id = resolvedPkgId;

        const resolvedScheduleId = payload.preferred_payment_schedule_template_id
            ?? (responses['payment_schedule_template_id'] != null
                ? Number(responses['payment_schedule_template_id'])
                : null);
        if (resolvedScheduleId) inquiryUpdate.preferred_payment_schedule_template_id = resolvedScheduleId;

        if (!existingInquiry?.event_category && responses['event_type']) {
            inquiryUpdate.event_category = String(responses['event_type']).trim();
        }

        if (Object.keys(inquiryUpdate).length > 0) {
            await this.prisma.inquiries.update({
                where: { id: payload.inquiry_id },
                data: inquiryUpdate as Prisma.inquiriesUpdateInput,
            });
            await this.inquiryTasksService.syncReviewInquiryAutoSubtasks(payload.inquiry_id!);

            if (resolvedPkgId && !existingInquiry?.selected_package_id) {
                try {
                    await this.inquiryPackageService.handlePackageSelection(payload.inquiry_id!, resolvedPkgId, brandId);
                } catch (err) {
                    this.logger.error(`Failed to create inquiry package snapshot for inquiry ${payload.inquiry_id}:`, err instanceof Error ? err.stack : err);
                }
            }
        }

        if (existingInquiry?.contact) {
            const contactUpdate: Record<string, string> = {};
            const c = existingInquiry.contact;
            const isPlaceholderEmail = c.email?.startsWith('pending_') && c.email?.endsWith('@temp.com');
            if ((!c.first_name || c.first_name === 'Unknown') && responses['contact_first_name'])
                contactUpdate.first_name = responses['contact_first_name'] as string;
            if ((!c.last_name || c.last_name === 'Lead') && responses['contact_last_name'])
                contactUpdate.last_name = responses['contact_last_name'] as string;
            if ((!c.email || isPlaceholderEmail) && responses['contact_email'])
                contactUpdate.email = responses['contact_email'] as string;
            if (!c.phone_number && responses['contact_phone'])
                contactUpdate.phone_number = responses['contact_phone'] as string;
            if (Object.keys(contactUpdate).length > 0) {
                await this.prisma.contacts.update({ where: { id: existingInquiry.contact.id }, data: contactUpdate });
            }
        }

        const prefillFirstName = ((responses['contact_first_name'] as string | undefined)?.trim()) || existingInquiry?.contact?.first_name || '';
        const prefillLastName = ((responses['contact_last_name'] as string | undefined)?.trim()) || existingInquiry?.contact?.last_name || '';
        const prefillContactName = [prefillFirstName, prefillLastName].filter(Boolean).join(' ');
        try {
            await this.prefillService.prefillLocationSlots(payload.inquiry_id!, responses, brandId);
            await this.prefillService.prefillSubjectNames(payload.inquiry_id!, responses, prefillContactName);
        } catch (err) {
            this.logger.error(`Inquiry Wizard prefill error for inquiry ${payload.inquiry_id}:`, err instanceof Error ? err.stack : err);
        }

        return { inquiryId: payload.inquiry_id!, contactId };
    }

    async createNewInquiry(
        payload: CreateInquiryWizardSubmissionDto,
        brandId: number,
        source: 'public' | 'studio' = 'studio',
    ): Promise<{ inquiryId?: number; contactId?: number; reviewNote?: string }> {
        const responses = payload.responses || {};
        const contact = payload.contact || {};
        const inquiry = payload.inquiry || {};
        const { randomUUID } = await import('crypto');
        const timeframe = typeof responses['wedding_date_approx'] === 'string' ? responses['wedding_date_approx'] : null;
        let eventDate;
        try {
            eventDate = resolveInquiryEventDate({
                dateState: typeof responses['date_state'] === 'string' ? responses['date_state'] : null,
                exactDate: typeof responses['wedding_date'] === 'string' ? responses['wedding_date'] : inquiry.wedding_date,
                timeframe,
                source,
                allowHistorical: source === 'studio',
            });
        } catch (error) {
            if (error instanceof EventDateRejectedError) {
                throw new BadRequestException({ message: error.message, code: error.code });
            }
            throw error;
        }

        const inferredInquiry: CreateInquiryDto = {
            wedding_date: eventDate.wedding_date ?? undefined,
            date_state: eventDate.date_state,
            event_timeframe: eventDate.event_timeframe ?? undefined,
            allow_historical_date: source === 'studio',
            guest_count: responses['guest_count_state'] === 'unknown'
                ? undefined
                : (inquiry.guest_count || (responses['guest_count'] as string)) as string | undefined,
            notes: notesFromWizard(inquiry.notes, responses),
            lead_source: inquiry.lead_source || (responses['lead_source'] as string) || 'Inquiry Wizard',
            lead_source_details: inquiry.lead_source_details || JSON.stringify(responses),
            selected_package_id: payload.selected_package_id || inquiry.selected_package_id,
            status: $Enums.inquiries_status.New,
            first_name: contact.first_name || (responses['contact_first_name'] as string) || 'Unknown',
            last_name: contact.last_name || (responses['contact_last_name'] as string) || '',
            email: contact.email || (responses['contact_email'] as string) || `inquiry_wizard_${Date.now()}@temp.com`,
            phone_number: contact.phone_number || (responses['contact_phone'] as string) || '',
        };

        const scheduleId = payload.preferred_payment_schedule_template_id
            ?? (responses['payment_schedule_template_id'] != null
                ? Number(responses['payment_schedule_template_id'])
                : undefined);
        if (scheduleId) inferredInquiry.preferred_payment_schedule_template_id = scheduleId;

        if (responses['event_type']) {
            inferredInquiry.event_category = String(responses['event_type']).trim();
        }

        let reviewNote: string | undefined;
        let createOptions: { attachAccount?: boolean; reuseContact?: boolean } | undefined;
        if (source === 'public') {
            const existing = await this.prisma.contacts.findUnique({
                where: { email: inferredInquiry.email },
                select: { id: true, brand_id: true },
            });
            if (existing) {
                const accountIds = existing.brand_id != null && existing.brand_id !== brandId
                    ? []
                    : (await this.prisma.client_contacts.findMany({
                        where: { contact_id: existing.id, client: { brand_id: brandId, archived_at: null } },
                        select: { client_id: true },
                    })).map((row) => row.client_id);
                const match = classifyPublicEmail({
                    existingBrandId: existing.brand_id,
                    submittingBrandId: brandId,
                    accountIds,
                });
                reviewNote = studioMatchNote(match) ?? undefined;
                if (match.kind === 'hold') return { reviewNote };
                createOptions = { attachAccount: false, reuseContact: true };
            }
        } else {
            const existing = await this.prisma.contacts.findUnique({
                where: { email: inferredInquiry.email },
                select: { id: true, brand_id: true },
            });
            // Reuse the row so a blank studio surname does not replace a stored one such as Lead.
            if (existing && (existing.brand_id == null || existing.brand_id === brandId)) {
                const clientId = payload.client_id;
                createOptions = {
                    reuseContact: true,
                    ...(Number.isInteger(clientId) && (clientId as number) > 0 ? { clientId: clientId as number } : {}),
                };
            }
        }

        const createdInquiry = await this.inquiryCrudService.create(inferredInquiry, brandId, createOptions);
        const portalToken = randomUUID();
        const pendingAccountLink = createOptions?.attachAccount === false;
        await this.prisma.inquiries.update({
            where: { id: createdInquiry.id },
            data: {
                portal_token: portalToken,
                ...(pendingAccountLink
                    ? {
                        workflow_status: {
                            account_link_pending: 'true',
                        },
                    }
                    : {}),
            },
        });

        const linkedContact = await this.prisma.contacts.findUnique({
            where: { email: inferredInquiry.email },
            select: { id: true },
        });

        // Prefill location slots + subject names (mirrors linkToExistingInquiry)
        const prefillContactName = [inferredInquiry.first_name, inferredInquiry.last_name].filter(Boolean).join(' ');
        try {
            await this.prefillService.prefillLocationSlots(createdInquiry.id, responses, brandId);
            await this.prefillService.prefillSubjectNames(createdInquiry.id, responses, prefillContactName);
        } catch (err) {
            this.logger.error(`Inquiry Wizard prefill error for new inquiry ${createdInquiry.id}:`, err instanceof Error ? err.stack : err);
        }

        return { inquiryId: createdInquiry.id, contactId: linkedContact?.id, reviewNote };
    }

    async createInquiryFromResponses(responses: Record<string, unknown>, brandId: number): Promise<number> {
        const timeframe = typeof responses['wedding_date_approx'] === 'string' ? responses['wedding_date_approx'] : null;
        const eventDate = resolveInquiryEventDate({
            dateState: typeof responses['date_state'] === 'string' ? responses['date_state'] : null,
            exactDate: typeof responses['wedding_date'] === 'string' ? responses['wedding_date'] : undefined,
            timeframe,
            source: 'studio',
            allowHistorical: true,
        });
        const inferredInquiry = {
            wedding_date: eventDate.wedding_date ?? undefined,
            date_state: eventDate.date_state,
            event_timeframe: eventDate.event_timeframe ?? undefined,
            allow_historical_date: true,
            guest_count: responses['guest_count_state'] === 'unknown'
                ? undefined
                : (responses['guest_count'] as string),
            notes: notesFromWizard(undefined, responses),
            lead_source: (responses['lead_source'] as string) || 'Inquiry Wizard',
            lead_source_details: JSON.stringify(responses),
            selected_package_id: cataloguePackageId(responses['selected_package']),
            status: $Enums.inquiries_status.New,
            first_name: (responses['contact_first_name'] as string) || 'Unknown',
            last_name: (responses['contact_last_name'] as string) || '',
            email: (responses['contact_email'] as string) || `inquiry_wizard_${Date.now()}@temp.com`,
            phone_number: (responses['contact_phone'] as string) || '',
        };
        const created = await this.inquiryCrudService.create(inferredInquiry, brandId);
        return created.id;
    }
}
