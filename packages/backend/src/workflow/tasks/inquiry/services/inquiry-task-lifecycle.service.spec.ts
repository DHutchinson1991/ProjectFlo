import { NotFoundException } from '@nestjs/common';
import { InquiryTaskLifecycleService } from './inquiry-task-lifecycle.service';
import type { PrismaService } from '../../../../platform/prisma/prisma.service';
import type { InquiryTaskStatusService } from './inquiry-task-status.service';

function serviceWith(inquiry: { id: number } | null) {
    const prisma = {
        inquiries: { findFirst: jest.fn().mockResolvedValue(inquiry) },
        inquiry_tasks: { findMany: jest.fn().mockResolvedValue([{ id: 7 }]) },
    };
    const service = new InquiryTaskLifecycleService(
        prisma as unknown as PrismaService,
        {} as InquiryTaskStatusService,
    );
    return { service, prisma };
}

describe('InquiryTaskLifecycleService ownership', () => {
    it('lists tasks of a booked (archived) inquiry in the same brand', async () => {
        const { service, prisma } = serviceWith({ id: 298 });

        await expect(service.findAllForInquiry(298, 1)).resolves.toEqual([{ id: 7 }]);
        expect(prisma.inquiries.findFirst).toHaveBeenCalledWith({
            where: { id: 298, contact: { brand_id: 1 } },
            select: { id: true },
        });
    });

    it('still requires the brand when listing tasks', async () => {
        const { service } = serviceWith(null);

        await expect(service.findAllForInquiry(298, 2)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('keeps archived inquiries out of the default ownership check', async () => {
        const { service, prisma } = serviceWith({ id: 298 });

        await service.verifyInquiryOwnership(298, 1);
        expect(prisma.inquiries.findFirst).toHaveBeenCalledWith({
            where: { id: 298, contact: { brand_id: 1 }, archived_at: null },
            select: { id: true },
        });
    });
});
