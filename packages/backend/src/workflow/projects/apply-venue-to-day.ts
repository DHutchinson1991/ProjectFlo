import { Prisma } from '@prisma/client';

type VenueDb = {
    projectActivity: Prisma.TransactionClient['projectActivity'];
    projectLocationSlot: Prisma.TransactionClient['projectLocationSlot'];
};

/** Every activity place and every location slot on the day becomes the couple's venue. */
export async function applyVenueToDay(
    db: VenueDb,
    dayId: number,
    venueName: string,
    venueAddress: string | null,
    owner: { project_id?: number | null; inquiry_id?: number | null },
): Promise<void> {
    const name = venueName.trim();
    if (!name) return;

    await db.projectActivity.updateMany({
        where: { project_event_day_id: dayId },
        data: { location_label: name },
    });

    const described = await db.projectActivity.findMany({
        where: { project_event_day_id: dayId, description: { contains: '{{location_label}}' } },
        select: { id: true, description: true },
    });
    for (const activity of described) {
        if (!activity.description) continue;
        await db.projectActivity.update({
            where: { id: activity.id },
            data: { description: activity.description.replaceAll('{{location_label}}', name) },
        });
    }

    const updated = await db.projectLocationSlot.updateMany({
        where: { project_event_day_id: dayId },
        data: { name, address: venueAddress },
    });
    if (updated.count > 0 || (!owner.project_id && !owner.inquiry_id)) return;

    await db.projectLocationSlot.create({
        data: {
            ...(owner.project_id ? { project_id: owner.project_id } : { inquiry_id: owner.inquiry_id! }),
            project_event_day_id: dayId,
            location_number: 1,
            name,
            address: venueAddress,
            order_index: 0,
        },
    });
}
