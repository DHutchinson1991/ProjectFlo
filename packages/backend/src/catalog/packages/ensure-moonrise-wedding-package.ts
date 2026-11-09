import { Prisma, PrismaClient } from '@prisma/client';

export const MOONRISE_WEDDING_PACKAGE_NAME = 'Moonrise Wedding';
export const MOONRISE_WEDDING_FILM_NAME = 'Wedding film';
export const MOONRISE_WEDDING_FILM_FEE = 1800;
const ANDY_EMAIL = 'andy.galloway@projectflo.co.uk';
const CAMERA_CODE = 'CAM-R5-001';

type PackageDb = Pick<
    PrismaClient,
    | 'brands'
    | 'eventDay'
    | 'service_packages'
    | 'packageEventDay'
    | 'package_sets'
    | 'package_set_slots'
    | 'packageCrewSlot'
    | 'packageCrewSlotEquipment'
    | 'packageDeliverable'
    | 'contacts'
    | 'job_roles'
    | 'equipment'
>;

/**
 * A selectable Wedding package with one Wedding Day.
 * The day keeps a videographer, the Canon R5, and a Wedding film fee
 * when those rows are missing, so attaching the package can write an estimate.
 * Clone fills Bridal Prep through Send Off from the day template.
 * The Standard slot is filled only while it is empty.
 */
export async function ensureMoonriseWeddingPackage(db: PackageDb, brandId: number): Promise<void> {
    const weddingDay = await db.eventDay.findFirst({
        where: { brand_id: brandId, name: 'Wedding Day', is_active: true },
        select: { id: true },
    });
    if (!weddingDay) return;

    const set = await db.package_sets.findFirst({
        where: { brand_id: brandId, name: 'Wedding Packages' },
        select: { id: true },
    });
    const slot = set
        ? await db.package_set_slots.findFirst({
            where: { package_set_id: set.id, slot_label: 'Standard' },
            select: { id: true, service_package_id: true },
        })
        : null;

    let packageId = slot?.service_package_id ?? null;
    if (!packageId) {
        const named = await db.service_packages.findFirst({
            where: { brand_id: brandId, name: MOONRISE_WEDDING_PACKAGE_NAME, is_active: true },
            select: { id: true },
        });
        if (named) {
            packageId = named.id;
        } else {
            const brand = await db.brands.findUnique({
                where: { id: brandId },
                select: { currency: true },
            });
            const created = await db.service_packages.create({
                data: {
                    brand_id: brandId,
                    name: MOONRISE_WEDDING_PACKAGE_NAME,
                    description: 'Wedding day coverage from bridal prep through send off.',
                    event_category: 'Wedding',
                    currency: brand?.currency || 'GBP',
                    is_active: true,
                },
                select: { id: true },
            });
            packageId = created.id;
        }

        if (slot && slot.service_package_id == null) {
            await db.package_set_slots.update({
                where: { id: slot.id },
                data: { service_package_id: packageId },
            });
        } else if (set && !slot) {
            await db.package_set_slots.create({
                data: {
                    package_set_id: set.id,
                    slot_label: 'Standard',
                    order_index: 2,
                    service_package_id: packageId,
                },
            });
        }
    }

    const packageDay = await ensureWeddingDay(db, packageId, weddingDay.id);
    if (!packageDay) return;
    await ensureOffer(db, brandId, packageId, packageDay.id);
}

async function ensureWeddingDay(
    db: PackageDb,
    packageId: number,
    weddingDayId: number,
): Promise<{ id: number } | null> {
    const existing = await db.packageEventDay.findFirst({
        where: { package_id: packageId, event_day_template_id: weddingDayId },
        select: { id: true },
    });
    if (existing) return existing;

    try {
        return await db.packageEventDay.create({
            data: {
                package_id: packageId,
                event_day_template_id: weddingDayId,
                order_index: 0,
            },
            select: { id: true },
        });
    } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
            throw error;
        }
        return db.packageEventDay.findFirst({
            where: { package_id: packageId, event_day_template_id: weddingDayId },
            select: { id: true },
        });
    }
}

async function ensureOffer(db: PackageDb, brandId: number, packageId: number, packageDayId: number) {
    const role = await db.job_roles.findFirst({
        where: { name: 'videographer' },
        select: { id: true },
    });
    const andy = await db.contacts.findUnique({
        where: { email: ANDY_EMAIL },
        select: { crew: { select: { id: true } } },
    });

    let crewSlot = role
        ? await db.packageCrewSlot.findFirst({
            where: { package_id: packageId, package_event_day_id: packageDayId, job_role_id: role.id },
            select: { id: true, crew_id: true },
        })
        : null;

    if (!crewSlot && role && andy?.crew) {
        crewSlot = await db.packageCrewSlot.create({
            data: {
                package_id: packageId,
                package_event_day_id: packageDayId,
                crew_id: andy.crew.id,
                job_role_id: role.id,
                hours: 8,
                label: 'Videographer',
                order_index: 0,
            },
            select: { id: true, crew_id: true },
        });
    } else if (crewSlot && crewSlot.crew_id == null && andy?.crew) {
        crewSlot = await db.packageCrewSlot.update({
            where: { id: crewSlot.id },
            data: { crew_id: andy.crew.id },
            select: { id: true, crew_id: true },
        });
    }

    if (crewSlot) {
        const camera = await db.equipment.findFirst({
            where: { brand_id: brandId, item_code: CAMERA_CODE },
            select: { id: true },
        });
        if (camera) {
            const linked = await db.packageCrewSlotEquipment.findFirst({
                where: { package_crew_slot_id: crewSlot.id, equipment_id: camera.id },
                select: { id: true },
            });
            if (!linked) {
                await db.packageCrewSlotEquipment.create({
                    data: {
                        package_crew_slot_id: crewSlot.id,
                        equipment_id: camera.id,
                        is_primary: true,
                    },
                });
            }
        }
    }

    const film = await db.packageDeliverable.findFirst({
        where: { package_id: packageId, name: MOONRISE_WEDDING_FILM_NAME },
        select: { id: true, price: true },
    });
    if (!film) {
        const deliverableCount = await db.packageDeliverable.count({ where: { package_id: packageId } });
        if (deliverableCount === 0) {
            await db.packageDeliverable.create({
                data: {
                    package_id: packageId,
                    name: MOONRISE_WEDDING_FILM_NAME,
                    price: new Prisma.Decimal(MOONRISE_WEDDING_FILM_FEE),
                    order_index: 0,
                },
            });
        }
        return;
    }
    if (Number(film.price) === 0) {
        await db.packageDeliverable.update({
            where: { id: film.id },
            data: { price: new Prisma.Decimal(MOONRISE_WEDDING_FILM_FEE) },
        });
    }
}
