import { BadRequestException } from '@nestjs/common';
import { InquiryDiscoverySkipService } from './inquiry-discovery-skip.service';

describe('InquiryDiscoverySkipService', () => {
    function build(workflowStatus: unknown = null) {
        const prisma = {
            inquiries: {
                findFirst: jest.fn().mockResolvedValue({ id: 630, workflow_status: workflowStatus }),
                update: jest.fn().mockResolvedValue({ id: 630 }),
            },
        };
        const inquiryTasks = {
            setAutoSubtaskStatus: jest.fn().mockResolvedValue([]),
        };
        const service = new InquiryDiscoverySkipService(prisma as never, inquiryTasks as never);
        return { service, prisma, inquiryTasks };
    }

    it('rejects an empty reason', async () => {
        const { service, inquiryTasks } = build();
        await expect(service.skipDiscovery(630, 1, '   ')).rejects.toBeInstanceOf(BadRequestException);
        expect(inquiryTasks.setAutoSubtaskStatus).not.toHaveBeenCalled();
    });

    it('stores the reason and completes schedule_discovery_call', async () => {
        const { service, prisma, inquiryTasks } = build();
        const result = await service.skipDiscovery(630, 1, 'Already scoped by email');
        expect(result.skipped).toBe(true);
        expect(result.reason).toBe('Already scoped by email');
        expect(prisma.inquiries.update).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 630 },
            data: expect.objectContaining({
                workflow_status: expect.objectContaining({
                    discovery_skip_reason: 'Already scoped by email',
                }),
            }),
        }));
        expect(inquiryTasks.setAutoSubtaskStatus).toHaveBeenCalledWith(630, 'schedule_discovery_call', true);
    });

    it('is idempotent when discovery was already skipped', async () => {
        const { service, prisma, inquiryTasks } = build({
            discovery_skip_reason: 'Already done',
            discovery_skipped_at: '2026-12-01T00:00:00.000Z',
        });
        const result = await service.skipDiscovery(630, 1, 'Another reason');
        expect(result.reason).toBe('Already done');
        expect(prisma.inquiries.update).not.toHaveBeenCalled();
        expect(inquiryTasks.setAutoSubtaskStatus).toHaveBeenCalledWith(630, 'schedule_discovery_call', true);
    });
});
