import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../platform/prisma/prisma.service';
import { type InquiryTaskSubtaskKey } from '../constants/inquiry-task-subtasks.constants';

const TERMINAL_INQUIRY_STATUSES = new Set(['Booked', 'Closed_Lost']);

/** Work order: schedule call → qualify → welcome → send proposal → book. */
const INQUIRY_STATUS_RANK: Record<string, number> = {
    New: 0,
    Discovery_Call: 1,
    Qualified: 2,
    Contacted: 3,
    Proposal_Sent: 4,
    Booked: 5,
};

@Injectable()
export class InquiryTaskStatusService {
    constructor(private prisma: PrismaService) {}

    async syncTaskStatusFromSubtasks(taskId: number, completedById?: number) {
        const task = await this.prisma.inquiry_tasks.findUnique({
            where: { id: taskId },
            select: { id: true, status: true, parent_inquiry_task_id: true },
        });
        if (!task) return;

        const subtasks = await this.prisma.inquiry_task_subtasks.findMany({
            where: { inquiry_task_id: taskId },
            select: { status: true },
        });
        if (subtasks.length === 0) return;

        const allCompleted = subtasks.every((s) => s.status === 'Completed');
        const anyCompleted = subtasks.some((s) => s.status === 'Completed');
        const anyInProgress = subtasks.some((s) => s.status === 'In_Progress');
        const nextStatus = allCompleted ? 'Completed' : (anyInProgress || anyCompleted) ? 'In_Progress' : 'To_Do';

        if (task.status !== nextStatus) {
            await this.prisma.inquiry_tasks.update({
                where: { id: taskId },
                data: allCompleted
                    ? { status: 'Completed', completed_at: new Date(), completed_by_id: completedById ?? null }
                    : { status: nextStatus, completed_at: null, completed_by_id: null },
            });
        }

        await this.syncParentStageStatus(task.parent_inquiry_task_id, completedById);
    }

    async syncParentStageStatus(parentId: number | null, completedById?: number) {
        if (!parentId) return;

        const parent = await this.prisma.inquiry_tasks.findUnique({ where: { id: parentId } });
        if (!parent || !parent.is_task_group) return;

        const children = await this.prisma.inquiry_tasks.findMany({
            where: { parent_inquiry_task_id: parentId, is_active: true },
            select: { status: true },
        });
        if (children.length === 0) return;

        const allCompleted = children.every((c) => c.status === 'Completed');
        const anyCompleted = children.some((c) => c.status === 'Completed');
        const anyInProgress = children.some((c) => c.status === 'In_Progress');
        const nextStatus = allCompleted ? 'Completed' : (anyInProgress || anyCompleted) ? 'In_Progress' : 'To_Do';

        if (parent.status === nextStatus) return;

        await this.prisma.inquiry_tasks.update({
            where: { id: parentId },
            data: allCompleted
                ? { status: 'Completed', completed_at: new Date(), completed_by_id: completedById ?? null }
                : { status: nextStatus, completed_at: null, completed_by_id: null },
        });
    }

    async syncReviewInquiryAutoSubtasks(inquiryId: number) {
        const inquiry = await this.prisma.inquiries.findUnique({
            where: { id: inquiryId },
            select: {
                id: true, wedding_date: true, event_category: true, selected_package_id: true,
                contact: { select: { email: true, phone_number: true } },
            },
        });
        if (!inquiry) return;

        await this.setAutoSubtaskStatus(inquiryId, 'verify_contact_details', Boolean(inquiry.contact?.email && inquiry.contact?.phone_number));
        await this.setAutoSubtaskStatus(inquiryId, 'verify_event_date', Boolean(inquiry.wedding_date));
        await this.setAutoSubtaskStatus(inquiryId, 'verify_event_type', Boolean(inquiry.event_category));
        await this.setAutoSubtaskStatus(inquiryId, 'confirm_package_selection', Boolean(inquiry.selected_package_id));

        // Estimate is reviewed if any Sent estimate exists
        const sentEstimate = await this.prisma.estimates.findFirst({
            where: { inquiry_id: inquiryId, status: 'Sent' },
            select: { id: true },
        });
        if (sentEstimate) {
            await this.setAutoSubtaskStatus(inquiryId, 'review_estimate', true);
        }
    }

    async setAutoSubtaskStatus(inquiryId: number, subtaskKey: InquiryTaskSubtaskKey, isComplete: boolean, completedById?: number) {
        const subtasks = await this.prisma.inquiry_task_subtasks.findMany({
            where: {
                subtask_key: subtaskKey,
                inquiry_task: { inquiry_id: inquiryId, is_active: true },
            },
            select: { id: true, inquiry_task_id: true, status: true },
        });

        if (subtasks.length === 0) return [];

        const nextStatus = isComplete ? 'Completed' : 'To_Do';
        const updatedTaskIds = new Set<number>();
        let newlyCompleted = false;

        for (const subtask of subtasks) {
            if (subtask.status === nextStatus) {
                updatedTaskIds.add(subtask.inquiry_task_id);
                continue;
            }
            await this.prisma.inquiry_task_subtasks.update({
                where: { id: subtask.id },
                data: isComplete
                    ? { status: 'Completed', completed_at: new Date(), completed_by_id: completedById ?? null }
                    : { status: 'To_Do', completed_at: null, completed_by_id: null },
            });
            updatedTaskIds.add(subtask.inquiry_task_id);
            if (isComplete) newlyCompleted = true;
        }

        for (const taskId of updatedTaskIds) {
            await this.syncTaskStatusFromSubtasks(taskId, completedById);
        }

        if (newlyCompleted) {
            await this.handleSubtaskCompletionSideEffects(inquiryId, subtaskKey);
        }

        return [...updatedTaskIds];
    }

    async handleSubtaskCompletionSideEffects(inquiryId: number, subtaskKey: InquiryTaskSubtaskKey) {
        if (subtaskKey === 'schedule_discovery_call') {
            await this.setInquiryStatusIfOpen(inquiryId, 'Discovery_Call');
            return;
        }

        if (subtaskKey === 'mark_inquiry_qualified') {
            await this.setInquiryStatusIfOpen(inquiryId, 'Qualified');
            return;
        }

        if (subtaskKey === 'send_welcome_response') {
            await this.setInquiryStatusIfOpen(inquiryId, 'Contacted');
            const inquiry = await this.prisma.inquiries.findUnique({
                where: { id: inquiryId },
                select: { id: true, contact_id: true },
            });
            if (!inquiry) return;

            await this.prisma.communications_log.create({
                data: {
                    contact_id: inquiry.contact_id,
                    type: 'welcome_outreach',
                    notes: 'Welcome response sent from Qualify & Respond card.',
                },
            });
        }
    }

    private async setInquiryStatusIfOpen(inquiryId: number, status: 'Qualified' | 'Contacted' | 'Discovery_Call' | 'Proposal_Sent') {
        const inquiry = await this.prisma.inquiries.findUnique({
            where: { id: inquiryId },
            select: { status: true },
        });
        if (!inquiry || TERMINAL_INQUIRY_STATUSES.has(inquiry.status)) return;
        const currentRank = INQUIRY_STATUS_RANK[inquiry.status] ?? 0;
        const nextRank = INQUIRY_STATUS_RANK[status] ?? 0;
        if (nextRank <= currentRank) return;
        await this.prisma.inquiries.update({
            where: { id: inquiryId },
            data: { status },
        });
    }
}
