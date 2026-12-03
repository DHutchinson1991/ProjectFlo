import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { InquiryTasksService } from '../../tasks/inquiry/services/inquiry-tasks.service';

const SKIP_REASON_KEY = 'discovery_skip_reason';
const SKIP_AT_KEY = 'discovery_skipped_at';

function readSkip(workflowStatus: unknown): { reason: string; skippedAt: string } | null {
    if (!workflowStatus || typeof workflowStatus !== 'object' || Array.isArray(workflowStatus)) {
        return null;
    }
    const row = workflowStatus as Record<string, unknown>;
    const reason = typeof row[SKIP_REASON_KEY] === 'string' ? row[SKIP_REASON_KEY].trim() : '';
    const skippedAt = typeof row[SKIP_AT_KEY] === 'string' ? row[SKIP_AT_KEY].trim() : '';
    if (!reason || !skippedAt) return null;
    return { reason, skippedAt };
}

function withSkip(workflowStatus: unknown, reason: string, skippedAt: string): Record<string, string> {
    const base =
        workflowStatus && typeof workflowStatus === 'object' && !Array.isArray(workflowStatus)
            ? Object.fromEntries(
                Object.entries(workflowStatus as Record<string, unknown>)
                    .filter(([, value]) => typeof value === 'string')
                    .map(([key, value]) => [key, value as string]),
            )
            : {};
    return {
        ...base,
        [SKIP_REASON_KEY]: reason,
        [SKIP_AT_KEY]: skippedAt,
    };
}

@Injectable()
export class InquiryDiscoverySkipService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly inquiryTasks: InquiryTasksService,
    ) {}

    async skipDiscovery(inquiryId: number, brandId: number, reason: string) {
        const trimmed = typeof reason === 'string' ? reason.trim() : '';
        if (!trimmed) {
            throw new BadRequestException('A reason is required to skip discovery');
        }

        const inquiry = await this.prisma.inquiries.findFirst({
            where: { id: inquiryId, contact: { brand_id: brandId }, archived_at: null },
            select: { id: true, workflow_status: true },
        });
        if (!inquiry) {
            throw new NotFoundException(`Inquiry ${inquiryId} not found`);
        }

        const existing = readSkip(inquiry.workflow_status);
        if (existing) {
            await this.inquiryTasks.setAutoSubtaskStatus(inquiryId, 'schedule_discovery_call', true);
            return {
                inquiry_id: inquiryId,
                skipped: true,
                reason: existing.reason,
                skipped_at: existing.skippedAt,
            };
        }

        const skippedAt = new Date().toISOString();
        await this.prisma.inquiries.update({
            where: { id: inquiryId },
            data: { workflow_status: withSkip(inquiry.workflow_status, trimmed, skippedAt) as Prisma.InputJsonValue },
        });

        await this.inquiryTasks.setAutoSubtaskStatus(inquiryId, 'schedule_discovery_call', true);

        return {
            inquiry_id: inquiryId,
            skipped: true,
            reason: trimmed,
            skipped_at: skippedAt,
        };
    }
}
