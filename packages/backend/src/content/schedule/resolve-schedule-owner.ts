import { PrismaService } from '../../platform/prisma/prisma.service';
import { InstanceOwner } from './types/instance-owner.type';

/**
 * After booking, the schedule rows move onto the project. Inquiry screens
 * still ask for the inquiry id, so follow the booked project when the
 * inquiry itself no longer owns any days.
 */
export async function resolveReadableScheduleOwner(
    prisma: PrismaService,
    owner: InstanceOwner,
): Promise<InstanceOwner> {
    if (!owner.inquiry_id) return owner;

    const ownDays = await prisma.projectEventDay.count({
        where: { inquiry_id: owner.inquiry_id },
    });
    if (ownDays > 0) return owner;

    const project = await prisma.projects.findFirst({
        where: { inquiry_id: owner.inquiry_id, archived_at: null },
        select: { id: true },
    });
    return project ? { project_id: project.id } : owner;
}
