import { ConflictException, Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import { Prisma, InquiryWizardStage } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { CreateInquiryWizardSubmissionDto } from '../dto/create-inquiry-wizard-submission.dto';
import { UpdateInquiryWizardSubmissionDto } from '../dto/update-inquiry-wizard-submission.dto';
import { InquiryTasksService } from '../../tasks/inquiry/services/inquiry-tasks.service';
import { InquiryWizardTemplateService } from './inquiry-wizard-template.service';
import { InquiryWizardEstimateService } from './inquiry-wizard-estimate.service';
import { InquiryWizardLinkService } from './inquiry-wizard-link.service';
import { CalendarDiscoveryService } from '../../calendar/services/calendar-discovery.service';
import { discoveryCallRequest } from './discovery-call-request';
import { readDiscoveryNextAction } from './discovery-questionnaire-record';
import { NotificationsService } from '../../../platform/notifications/notifications.service';
import { InquiryColumnService } from '../../inquiries/services/inquiry-column.service';

@Injectable()
export class InquiryWizardSubmissionService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly inquiryTasksService: InquiryTasksService,
        private readonly templateService: InquiryWizardTemplateService,
        private readonly estimateService: InquiryWizardEstimateService,
        private readonly linkService: InquiryWizardLinkService,
        private readonly discoveryService: CalendarDiscoveryService,
        private readonly notifications: NotificationsService,
        @Inject(forwardRef(() => InquiryColumnService))
        private readonly column: InquiryColumnService,
    ) {}

    async listSubmissions(brandId?: number, inquiryId?: number, stage?: InquiryWizardStage) {
        return this.prisma.inquiry_wizard_submissions.findMany({
            where: {
                ...(brandId ? { brand_id: brandId } : {}),
                ...(inquiryId ? { inquiry_id: inquiryId } : {}),
                ...(stage ? { template: { stage } } : {}),
            },
            include: { template: true, inquiry: true, contact: true },
            orderBy: { submitted_at: 'desc' },
        });
    }

    async getSubmissionById(submissionId: number, brandId: number) {
        const submission = await this.prisma.inquiry_wizard_submissions.findFirst({
            where: { id: submissionId, brand_id: brandId },
            include: { template: { include: { questions: true } }, inquiry: true, contact: true },
        });
        if (!submission) {
            throw new NotFoundException('Inquiry wizard submission not found');
        }
        return submission;
    }

    async getSubmissionByInquiryId(inquiryId: number, brandId: number, stage?: InquiryWizardStage) {
        return this.prisma.inquiry_wizard_submissions.findFirst({
            where: {
                inquiry_id: inquiryId,
                brand_id: brandId,
                ...(stage ? { template: { stage } } : {}),
            },
            include: { template: { include: { questions: { orderBy: { order_index: 'asc' } } } } },
            orderBy: { submitted_at: 'desc' },
        });
    }

    async createSubmission(
        payload: CreateInquiryWizardSubmissionDto,
        brandId: number,
        source: 'public' | 'studio' = 'studio',
    ) {
        const template = await this.templateService.getTemplateById(payload.template_id, brandId);

        if (template.stage === InquiryWizardStage.DISCOVERY_CALL) {
            return this.createDiscoveryCallSubmission(payload, brandId, template.id);
        }

        let inquiryId: number | undefined;
        let contactId: number | undefined;
        let reviewNote: string | undefined;

        if (payload.inquiry_id) {
            const result = await this.linkService.linkToExistingInquiry(payload, brandId);
            inquiryId = result.inquiryId;
            contactId = result.contactId;
        } else if (payload.create_inquiry) {
            const result = await this.linkService.createNewInquiry(payload, brandId, source);
            inquiryId = result.inquiryId;
            contactId = result.contactId;
            reviewNote = result.reviewNote;
        }

        const submission = await this.prisma.inquiry_wizard_submissions.create({
            data: {
                brand_id: brandId,
                template_id: template.id,
                inquiry_id: inquiryId,
                contact_id: contactId,
                status: payload.status || 'submitted',
                responses: payload.responses as Prisma.InputJsonValue,
                ...(reviewNote ? { review_notes: reviewNote } : {}),
            },
            include: {
                template: { include: { questions: { orderBy: { order_index: 'asc' } } } },
                inquiry: { select: { id: true, portal_token: true } },
                contact: true,
            },
        });

        if (inquiryId) {
            await this.column.onIntakeSaved(inquiryId, brandId);
            await this.estimateService.autoCreateDraftEstimate(inquiryId);
            try {
                await this.holdRequestedDiscoveryCall(inquiryId, brandId, payload);
            } catch (error) {
                await this.undoFailedHold(submission.id, inquiryId, !payload.inquiry_id);
                throw error;
            }
        }

        return submission;
    }

    /**
     * A requested slot becomes an unconfirmed calendar hold. A taken slot
     * is a conflict so the couple can choose another time.
     */
    private async holdRequestedDiscoveryCall(
        inquiryId: number,
        brandId: number,
        payload: CreateInquiryWizardSubmissionDto,
    ) {
        const request = discoveryCallRequest(payload.responses);
        if (!request) return;

        const contactName = [payload.contact?.first_name, payload.contact?.last_name]
            .filter(Boolean)
            .join(' ')
            || [
                payload.responses.contact_first_name,
                payload.responses.contact_last_name,
            ].filter((part) => typeof part === 'string' && part).join(' ');

        const held = await this.discoveryService.claimDiscoveryCall({
            brandId,
            inquiryId,
            date: request.date,
            time: request.time,
            method: request.method,
            contactName: contactName || undefined,
        });
        if (!held.held) {
            throw new ConflictException(holdFailureMessage(held.reason));
        }
    }

    /** Drop the submission, and archive an inquiry this request just created. */
    private async undoFailedHold(submissionId: number, inquiryId: number, createdNew: boolean) {
        try {
            await this.prisma.inquiry_wizard_submissions.delete({ where: { id: submissionId } });
        } catch {
            // The conflict still has to reach the couple.
        }
        if (!createdNew) return;
        try {
            await this.prisma.inquiries.update({
                where: { id: inquiryId },
                data: { archived_at: new Date() },
            });
        } catch {
            // The conflict still has to reach the couple.
        }
    }

    /**
     * DISCOVERY_CALL-stage submissions skip inquiry creation/linking and
     * estimate generation entirely — they're always attached to an inquiry
     * that already exists by the time the discovery call happens.
     */
    private async createDiscoveryCallSubmission(
        payload: CreateInquiryWizardSubmissionDto,
        brandId: number,
        templateId: number,
    ) {
        const submission = await this.prisma.inquiry_wizard_submissions.create({
            data: {
                brand_id: brandId,
                template_id: templateId,
                inquiry_id: payload.inquiry_id,
                status: payload.status === 'completed' ? 'completed' : 'draft',
                responses: payload.responses as Prisma.InputJsonValue,
                call_notes: payload.call_notes,
                transcript: payload.transcript,
                sentiment: (payload.sentiment ?? undefined) as Prisma.InputJsonValue | undefined,
                call_duration_seconds: payload.call_duration_seconds,
            },
            include: {
                template: { include: { questions: { orderBy: { order_index: 'asc' } } } },
                inquiry: true,
                contact: true,
            },
        });

        if (payload.inquiry_id) {
            await this.syncDiscoveryFollowUp(
                payload.inquiry_id,
                payload.sentiment,
                payload.status === 'completed' ? 'completed' : 'draft',
            );
            await this.column.onDiscoverySaved(payload.inquiry_id, brandId);
        }

        return submission;
    }

    /**
     * Dates an existing task from the questionnaire. Does not create tasks,
     * send proposals, create quotes, or contact the customer.
     * The Discovery Call task is completed only when the studio marks the questionnaire complete.
     */
    async syncDiscoveryFollowUp(
        inquiryId: number,
        sentiment: unknown,
        status: 'draft' | 'completed',
    ) {
        const next = readDiscoveryNextAction(sentiment);
        const dueDate = next.followUpDate ? new Date(`${next.followUpDate}T12:00:00.000Z`) : null;

        if (dueDate) {
            for (const taskName of next.taskNames) {
                if (status === 'completed' && taskName === 'Discovery Call') continue;
                const task = await this.prisma.inquiry_tasks.findFirst({
                    where: {
                        inquiry_id: inquiryId,
                        name: taskName,
                        is_active: true,
                        status: { not: 'Completed' },
                    },
                    select: { id: true },
                });
                if (!task) continue;
                await this.prisma.inquiry_tasks.update({
                    where: { id: task.id },
                    data: { due_date: dueDate },
                });
            }
        }

        if (status !== 'completed') return;

        try {
            await this.inquiryTasksService.autoCompleteByName(inquiryId, 'Discovery Call');
        } catch {
            // A task with subtasks stays as it is. The questionnaire is still saved.
        }
    }

    /** DISCOVERY_CALL-stage only: patch responses/call notes/transcript/sentiment on an existing submission. */
    async updateSubmission(submissionId: number, payload: UpdateInquiryWizardSubmissionDto, brandId: number) {
        const existing = await this.prisma.inquiry_wizard_submissions.findFirst({
            where: { id: submissionId, brand_id: brandId },
        });
        if (!existing) {
            throw new NotFoundException('Inquiry wizard submission not found');
        }

        const status = payload.status === 'completed'
            ? 'completed'
            : payload.status === 'draft'
                ? 'draft'
                : undefined;

        const updated = await this.prisma.inquiry_wizard_submissions.update({
            where: { id: submissionId },
            data: {
                ...(status ? { status } : {}),
                ...(payload.responses !== undefined && { responses: payload.responses as Prisma.InputJsonValue }),
                ...(payload.call_notes !== undefined && { call_notes: payload.call_notes }),
                ...(payload.transcript !== undefined && { transcript: payload.transcript }),
                ...(payload.sentiment !== undefined && { sentiment: payload.sentiment as Prisma.InputJsonValue }),
                ...(payload.call_duration_seconds !== undefined && { call_duration_seconds: payload.call_duration_seconds }),
            },
            include: {
                template: { include: { questions: { orderBy: { order_index: 'asc' } } } },
                inquiry: true,
                contact: true,
            },
        });

        if (existing.inquiry_id && status) {
            await this.syncDiscoveryFollowUp(
                existing.inquiry_id,
                payload.sentiment ?? existing.sentiment,
                status,
            );
        }
        if (existing.inquiry_id) {
            await this.column.onDiscoverySaved(existing.inquiry_id, brandId);
        }

        return updated;
    }

    async convertSubmission(submissionId: number, brandId: number) {
        const submission = await this.getSubmissionById(submissionId, brandId);
        if (submission.inquiry_id) return submission;

        const responses = submission.responses as Record<string, unknown>;
        const createdInquiryId = await this.linkService.createInquiryFromResponses(responses, brandId);

        return this.prisma.inquiry_wizard_submissions.update({
            where: { id: submission.id },
            data: { inquiry_id: createdInquiryId, status: 'converted' },
            include: {
                template: { include: { questions: { orderBy: { order_index: 'asc' } } } },
                inquiry: true,
                contact: true,
            },
        });
    }

    async reviewSubmission(
        submissionId: number,
        brandId: number,
        data: { review_notes?: string; review_checklist_state?: Record<string, unknown> },
    ) {
        const submission = await this.getSubmissionById(submissionId, brandId);

        const updated = await this.prisma.inquiry_wizard_submissions.update({
            where: { id: submissionId },
            data: {
                review_notes: data.review_notes,
                reviewed_at: new Date(),
                ...(data.review_checklist_state !== undefined
                    ? { review_checklist_state: data.review_checklist_state as Prisma.InputJsonValue }
                    : {}),
            },
            include: { template: { include: { questions: true } }, inquiry: true, contact: true },
        });

        if (submission.inquiry_id) {
            await this.inquiryTasksService.autoCompleteByName(submission.inquiry_id, 'Review Inquiry');
        }

        return updated;
    }

    async createPublicSubmission(token: string, payload: CreateInquiryWizardSubmissionDto) {
        const template = await this.templateService.findByShareToken(token);
        const submission = await this.createSubmission(
            { ...payload, template_id: template.id },
            template.brand_id,
            'public',
        );
        const inquiryId = submission.inquiry_id ?? submission.inquiry?.id;
        if (inquiryId) {
            await this.notifications.notifyInquiry(inquiryId, (name) => ({
                message: `New inquiry from ${name}`,
                linkUrl: `/inquiries/${inquiryId}`,
            }));
        }
        return { received: true };
    }

    async updateSubmissionResponses(submissionId: number, responses: Record<string, unknown>) {
        const submission = await this.prisma.inquiry_wizard_submissions.findUnique({
            where: { id: submissionId },
            select: { id: true, inquiry_id: true, responses: true },
        });
        if (!submission) throw new NotFoundException('Submission not found');

        const oldResponses = (submission.responses as Record<string, unknown>) || {};
        const merged = { ...oldResponses, ...responses };

        const updated = await this.prisma.inquiry_wizard_submissions.update({
            where: { id: submissionId },
            data: { responses: merged as Prisma.InputJsonValue },
            include: {
                template: { include: { questions: { orderBy: { order_index: 'asc' } } } },
                inquiry: { select: { id: true, portal_token: true } },
            },
        });

        // Sync payment schedule template ID to inquiry if it was updated
        if (submission.inquiry_id) {
            await this.column.onIntakeSaved(submission.inquiry_id, await this.brandForInquiry(submission.inquiry_id));
        }

        if ('payment_schedule_template_id' in responses && submission.inquiry_id) {
            const templateId = responses.payment_schedule_template_id;
            await this.prisma.inquiries.update({
                where: { id: submission.inquiry_id },
                data: {
                    preferred_payment_schedule_template_id:
                        typeof templateId === 'number' ? templateId : null,
                },
            });
        }

        return updated;
    }

    private async brandForInquiry(inquiryId: number): Promise<number> {
        const inquiry = await this.prisma.inquiries.findUnique({
            where: { id: inquiryId },
            select: { contact: { select: { brand_id: true } } },
        });
        return inquiry?.contact.brand_id ?? 0;
    }
}

function holdFailureMessage(reason?: string): string {
    if (reason === 'not_available_day') return 'That day is not open for calls. Pick another day.';
    if (reason === 'no_crew') return 'No one is available for a call that day. Pick another day.';
    return 'That time was just taken. Pick another slot.';
}
