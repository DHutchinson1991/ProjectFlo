import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { coupleLabel, readDayWideVenueFromSubmissions, readPartnerFromSubmissions } from '../clients/couple-name';
import { resolveInstanceDayDate } from './event-day-date';
import { applyVenueToDay } from './apply-venue-to-day';
import {
    coverageTasksToCreate,
    dueDateForOffset,
    libraryTasksToCreate,
    pickLeadSlot,
    POST_BOOKING_PHASES,
    sameUtcDay,
    weddingEventTitle,
    weddingInstant,
    type OffsetDates,
} from './wedding-sync.logic';

/**
 * Keeps a booked wedding as one record: calendar event, schedule day,
 * crew / venue / camera, and the tasks that stay open after booking.
 */
@Injectable()
export class WeddingSyncService {
    private readonly logger = new Logger(WeddingSyncService.name);

    constructor(private readonly prisma: PrismaService) {}

    async syncFromInquiry(inquiryId: number): Promise<void> {
        const project = await this.prisma.projects.findFirst({
            where: { inquiry_id: inquiryId, archived_at: null },
            select: { id: true },
        });
        if (project) {
            await this.syncProject(project.id);
            return;
        }
        await this.syncInquiryWithoutProject(inquiryId);
    }

    /** Date, venue, Andy, and one camera. Safe to run before the wedding is booked. */
    async stampSchedule(inquiryId: number): Promise<void> {
        const inquiry = await this.prisma.inquiries.findFirst({
            where: { id: inquiryId },
            include: { contact: { select: { brand_id: true } } },
        });
        if (!inquiry) return;

        const project = await this.prisma.projects.findFirst({
            where: { inquiry_id: inquiryId, archived_at: null },
            select: { id: true, brand_id: true, wedding_date: true },
        });
        const brandId = project?.brand_id ?? inquiry.contact.brand_id ?? null;
        const rawDate = project?.wedding_date ?? inquiry.wedding_date;
        const eventDate = rawDate ? weddingInstant(rawDate) : null;
        const submissions = await this.prisma.inquiry_wizard_submissions.findMany({
            where: { inquiry_id: inquiryId },
            orderBy: { submitted_at: 'asc' },
            select: { responses: true },
        });
        await this.stampDays({
            projectId: project?.id ?? null,
            inquiryId,
            brandId,
            eventDate,
            venue: readDayWideVenueFromSubmissions(submissions),
        });
    }

    async syncProject(projectId: number): Promise<void> {
        const project = await this.prisma.projects.findFirst({
            where: { id: projectId, archived_at: null },
            include: {
                contact: { select: { first_name: true, last_name: true, brand_id: true } },
            },
        });
        if (!project) return;

        const brandId = project.brand_id ?? project.contact?.brand_id ?? null;
        const inquiryId = project.inquiry_id;
        const eventDate = project.wedding_date ? weddingInstant(project.wedding_date) : null;
        const bookingDate = project.booking_date ? weddingInstant(project.booking_date) : weddingInstant(new Date());
        const deliveryDate = project.delivery_date ? weddingInstant(project.delivery_date) : null;
        const dates: OffsetDates = { booking: bookingDate, event: eventDate, delivery: deliveryDate };

        const submissions = inquiryId
            ? await this.prisma.inquiry_wizard_submissions.findMany({
                where: { inquiry_id: inquiryId },
                orderBy: { submitted_at: 'asc' },
                select: { responses: true },
            })
            : [];
        const partnerName = readPartnerFromSubmissions(submissions);
        const wizardVenue = readDayWideVenueFromSubmissions(submissions);
        const couple = coupleLabel(project.contact?.first_name, project.contact?.last_name, partnerName);

        const days = await this.prisma.projectEventDay.findMany({
            where: {
                OR: [
                    { project_id: projectId },
                    ...(inquiryId ? [{ inquiry_id: inquiryId }] : []),
                ],
            },
            orderBy: { order_index: 'asc' },
            include: {
                location_slots: { orderBy: { location_number: 'asc' } },
                day_crew_slots: {
                    orderBy: { order_index: 'asc' },
                    include: { equipment: { select: { id: true } } },
                },
            },
        });

        if (eventDate) {
            const refs = days.map((day) => ({ name: day.name, orderIndex: day.order_index }));
            for (const day of days) {
                const next = resolveInstanceDayDate({
                    dayName: day.name,
                    orderIndex: day.order_index,
                    days: refs,
                    eventDate,
                });
                if (!sameUtcDay(day.date, next)) {
                    await this.prisma.projectEventDay.update({
                        where: { id: day.id },
                        data: { date: next },
                    });
                }
            }
        }

        const primary = days.find((day) => /wedding/i.test(day.name)) ?? days[0] ?? null;
        const venue = await this.ensureVenue(primary, wizardVenue);
        const leadCrewId = await this.ensureLeadCrew(primary, brandId);
        await this.ensurePrimaryCamera(primary, leadCrewId, brandId);

        if (eventDate) {
            await this.upsertWeddingEvent({
                inquiryId,
                projectId,
                crewId: leadCrewId,
                title: weddingEventTitle(couple),
                when: eventDate,
                location: venue.name,
            });
        }

        if (inquiryId && eventDate && !sameUtcDay(await this.inquiryWeddingDate(inquiryId), eventDate)) {
            await this.prisma.inquiries.update({
                where: { id: inquiryId },
                data: { wedding_date: eventDate },
            });
        }

        if (inquiryId) {
            await this.completeBookingTasks(inquiryId);
            await this.refreshInquiryDueDates(inquiryId, dates);
        }
        await this.refreshProjectDueDates(projectId, dates);
        if (brandId) {
            await this.ensurePostBookingTasks(projectId, brandId, project.source_package_id, leadCrewId, dates);
            await this.ensureCoverageTasks(projectId, inquiryId, brandId, project.source_package_id, eventDate);
        }
    }

    private async syncInquiryWithoutProject(inquiryId: number): Promise<void> {
        const inquiry = await this.prisma.inquiries.findFirst({
            where: { id: inquiryId },
            include: { contact: { select: { first_name: true, last_name: true, brand_id: true } } },
        });
        if (!inquiry) return;

        await this.completeBookingTasks(inquiryId);
        const eventDate = inquiry.wedding_date ? weddingInstant(inquiry.wedding_date) : null;
        if (!eventDate || !inquiry.contact.brand_id) return;

        const crew = await this.brandCrew(inquiry.contact.brand_id);
        const submissions = await this.prisma.inquiry_wizard_submissions.findMany({
            where: { inquiry_id: inquiryId },
            orderBy: { submitted_at: 'asc' },
            select: { responses: true },
        });
        const venue = readDayWideVenueFromSubmissions(submissions);
        await this.stampDays({
            projectId: null,
            inquiryId,
            brandId: inquiry.contact.brand_id,
            eventDate,
            venue,
        });
        const couple = coupleLabel(
            inquiry.contact.first_name,
            inquiry.contact.last_name,
            readPartnerFromSubmissions(submissions),
        );
        await this.upsertWeddingEvent({
            inquiryId,
            projectId: null,
            crewId: crew?.id ?? null,
            title: weddingEventTitle(couple),
            when: eventDate,
            location: venue.name,
        });
    }

    private async stampDays(input: {
        projectId: number | null;
        inquiryId: number | null;
        brandId: number | null;
        eventDate: Date | null;
        venue: { name: string | null; address: string | null };
    }): Promise<void> {
        if (!input.projectId && !input.inquiryId) return;
        const days = await this.prisma.projectEventDay.findMany({
            where: {
                OR: [
                    ...(input.projectId ? [{ project_id: input.projectId }] : []),
                    ...(input.inquiryId ? [{ inquiry_id: input.inquiryId }] : []),
                ],
            },
            orderBy: { order_index: 'asc' },
            include: {
                location_slots: { orderBy: { location_number: 'asc' } },
                day_crew_slots: {
                    orderBy: { order_index: 'asc' },
                    include: { equipment: { select: { id: true } } },
                },
            },
        });
        if (days.length === 0) return;

        if (input.eventDate) {
            const refs = days.map((day) => ({ name: day.name, orderIndex: day.order_index }));
            for (const day of days) {
                const next = resolveInstanceDayDate({
                    dayName: day.name,
                    orderIndex: day.order_index,
                    days: refs,
                    eventDate: input.eventDate,
                });
                if (!sameUtcDay(day.date, next)) {
                    await this.prisma.projectEventDay.update({
                        where: { id: day.id },
                        data: { date: next },
                    });
                }
            }
        }

        for (const day of days) {
            await this.ensureInstanceMoments(day.id);
        }

        const primary = days.find((day) => /wedding/i.test(day.name)) ?? days[0];
        await this.ensureVenue(primary, input.venue);
        const leadCrewId = await this.ensureLeadCrew(primary, input.brandId);
        await this.ensurePrimaryCamera(primary, leadCrewId, input.brandId);
    }

    /** An activity with no moments takes the moments from the wedding-day preset of the same name. */
    private async ensureInstanceMoments(dayId: number): Promise<void> {
        const day = await this.prisma.projectEventDay.findUnique({
            where: { id: dayId },
            select: {
                project_id: true,
                inquiry_id: true,
                activities: {
                    select: { id: true, name: true, _count: { select: { moments: true } } },
                },
                event_day_template: {
                    select: {
                        activity_presets: {
                            where: { is_active: true },
                            select: {
                                name: true,
                                moments: {
                                    orderBy: { order_index: 'asc' },
                                    select: { name: true, description: true, duration_seconds: true, order_index: true },
                                },
                            },
                        },
                    },
                },
            },
        });
        if (!day?.event_day_template) return;
        const presets = new Map(
            day.event_day_template.activity_presets.map((preset) => [preset.name.trim().toLowerCase(), preset]),
        );
        const owner = day.project_id
            ? { project_id: day.project_id }
            : day.inquiry_id
                ? { inquiry_id: day.inquiry_id }
                : {};
        for (const activity of day.activities) {
            if (activity._count.moments > 0) continue;
            const preset = presets.get(activity.name.trim().toLowerCase());
            if (!preset || preset.moments.length === 0) continue;
            await this.prisma.projectActivityMoment.createMany({
                data: preset.moments.map((moment, index) => ({
                    ...owner,
                    project_activity_id: activity.id,
                    name: moment.name,
                    description: moment.description,
                    duration_seconds: moment.duration_seconds,
                    order_index: moment.order_index ?? index,
                })),
            });
        }
    }

    private async inquiryWeddingDate(inquiryId: number): Promise<Date | null> {
        const inquiry = await this.prisma.inquiries.findUnique({
            where: { id: inquiryId },
            select: { wedding_date: true },
        });
        return inquiry?.wedding_date ?? null;
    }

    private async brandCrew(brandId: number): Promise<{ id: number } | null> {
        const andy = await this.prisma.crew.findFirst({
            where: {
                contact: {
                    brand_id: brandId,
                    first_name: 'Andy',
                    last_name: 'Galloway',
                },
            },
            select: { id: true },
        });
        if (andy) return andy;
        return this.prisma.crew.findFirst({
            where: { contact: { brand_id: brandId } },
            orderBy: { id: 'asc' },
            select: { id: true },
        });
    }

    private async ensureVenue(
        day: { id: number; project_id: number | null; inquiry_id: number | null; location_slots: Array<{ id: number; name: string | null; address: string | null }> } | null,
        wizard: { name: string | null; address: string | null },
    ): Promise<{ name: string | null }> {
        if (!day) return { name: wizard.name };
        if (!wizard.name) {
            const named = day.location_slots.find((slot) => slot.name?.trim());
            return { name: named?.name?.trim() ?? null };
        }
        await applyVenueToDay(this.prisma, day.id, wizard.name, wizard.address, {
            project_id: day.project_id,
            inquiry_id: day.inquiry_id,
        });
        return { name: wizard.name };
    }

    private async ensureLeadCrew(
        day: {
            id: number;
            project_id: number | null;
            inquiry_id: number | null;
            day_crew_slots: Array<{ id: number; lead_type: string | null; crew_id: number | null; equipment: { id: number }[] }>;
        } | null,
        brandId: number | null,
    ): Promise<number | null> {
        const brandCrew = brandId ? await this.brandCrew(brandId) : null;
        if (!day) return brandCrew?.id ?? null;

        const lead = pickLeadSlot(day.day_crew_slots);
        if (lead && !lead.crew_id && brandCrew) {
            await this.prisma.projectCrewSlot.update({
                where: { id: lead.id },
                data: { crew_id: brandCrew.id },
            });
            lead.crew_id = brandCrew.id;
        }
        if (!lead && brandCrew && (day.project_id || day.inquiry_id)) {
            const role = await this.prisma.job_roles.findFirst({
                where: { name: 'videographer' },
                select: { id: true },
            });
            if (role) {
                const created = await this.prisma.projectCrewSlot.create({
                    data: {
                        ...(day.project_id ? { project_id: day.project_id } : { inquiry_id: day.inquiry_id }),
                        project_event_day_id: day.id,
                        crew_id: brandCrew.id,
                        job_role_id: role.id,
                        lead_type: 'videographer',
                        label: 'Lead Videographer',
                        order_index: 0,
                    },
                });
                day.day_crew_slots.push({
                    id: created.id,
                    lead_type: 'videographer',
                    crew_id: brandCrew.id,
                    equipment: [],
                });
            }
        }
        const filled = pickLeadSlot(day.day_crew_slots);
        if (filled?.id && filled.crew_id) {
            await this.linkLeadToDayActivities(day.id, filled.id);
        }
        return filled?.crew_id ?? brandCrew?.id ?? null;
    }

    /** A lead with nobody else on the day covers that day's activities. */
    private async linkLeadToDayActivities(dayId: number, slotId: number): Promise<void> {
        const existing = await this.prisma.projectCrewSlotActivity.count({
            where: { project_crew_slot_id: slotId },
        });
        if (existing > 0) return;
        const activities = await this.prisma.projectActivity.findMany({
            where: { project_event_day_id: dayId },
            select: { id: true },
        });
        if (activities.length === 0) return;
        await this.prisma.projectCrewSlotActivity.createMany({
            data: activities.map((activity) => ({
                project_crew_slot_id: slotId,
                project_activity_id: activity.id,
            })),
            skipDuplicates: true,
        });
    }

    private async ensurePrimaryCamera(
        day: { day_crew_slots: Array<{ id: number; lead_type: string | null; crew_id: number | null; equipment: { id: number }[] }> } | null,
        leadCrewId: number | null,
        brandId: number | null,
    ): Promise<void> {
        if (!day || !brandId) return;
        const lead = pickLeadSlot(day.day_crew_slots);
        if (!lead || lead.equipment.length > 0) return;
        if (leadCrewId && lead.crew_id !== leadCrewId) {
            lead.crew_id = leadCrewId;
        }
        const camera = await this.leadCamera(brandId, lead.crew_id ?? leadCrewId);
        if (!camera) return;

        await this.prisma.projectCrewSlotEquipment.create({
            data: { project_crew_slot_id: lead.id, equipment_id: camera.id, is_primary: true },
        });
        lead.equipment.push({ id: camera.id });
    }

    /** A camera Andy owns, otherwise the first camera on his three-camera preset. */
    private async leadCamera(brandId: number, crewId: number | null): Promise<{ id: number } | null> {
        if (crewId) {
            const owned = await this.prisma.equipment.findFirst({
                where: { brand_id: brandId, owner_id: crewId, category: 'CAMERA', is_active: true },
                orderBy: { id: 'asc' },
                select: { id: true },
            });
            if (owned) return owned;
        }
        const preset = await this.prisma.equipmentPreset.findUnique({
            where: { brand_id_name: { brand_id: brandId, name: 'Andy Galloway with 3 cameras' } },
            select: {
                slots: {
                    where: { slot_type: 'CAMERA', equipment_id: { not: null } },
                    orderBy: { order_index: 'asc' },
                    take: 1,
                    select: { equipment_id: true },
                },
            },
        });
        const equipmentId = preset?.slots[0]?.equipment_id;
        if (equipmentId) return { id: equipmentId };

        // The seeded preset's first camera is the first active brand camera when Andy owns none.
        return this.prisma.equipment.findFirst({
            where: { brand_id: brandId, category: 'CAMERA', is_active: true },
            orderBy: { id: 'asc' },
            select: { id: true },
        });
    }

    private async upsertWeddingEvent(input: {
        inquiryId: number | null;
        projectId: number | null;
        crewId: number | null;
        title: string;
        when: Date;
        location: string | null;
    }): Promise<void> {
        const existing = await this.prisma.calendar_events.findFirst({
            where: {
                event_type: 'WEDDING_DAY',
                OR: [
                    ...(input.inquiryId ? [{ inquiry_id: input.inquiryId }] : []),
                    ...(input.projectId ? [{ project_id: input.projectId }] : []),
                ],
            },
            select: { id: true, crew_id: true },
        });
        const data = {
            title: input.title,
            start_time: input.when,
            end_time: input.when,
            is_all_day: true,
            location: input.location,
            is_confirmed: true,
            ...(input.crewId
                ? { crew: { connect: { id: input.crewId } } }
                : existing?.crew_id
                    ? { crew: { disconnect: true } }
                    : {}),
            ...(input.projectId ? { project: { connect: { id: input.projectId } } } : {}),
            ...(input.inquiryId ? { inquiry: { connect: { id: input.inquiryId } } } : {}),
        };
        if (existing) {
            await this.prisma.calendar_events.update({ where: { id: existing.id }, data });
            return;
        }
        if (!input.inquiryId && !input.projectId) return;
        await this.prisma.calendar_events.create({
            data: {
                title: input.title,
                start_time: input.when,
                end_time: input.when,
                is_all_day: true,
                location: input.location,
                is_confirmed: true,
                event_type: 'WEDDING_DAY',
                ...(input.crewId ? { crew: { connect: { id: input.crewId } } } : {}),
                ...(input.projectId ? { project: { connect: { id: input.projectId } } } : {}),
                ...(input.inquiryId ? { inquiry: { connect: { id: input.inquiryId } } } : {}),
            },
        });
    }

    private async completeBookingTasks(inquiryId: number): Promise<void> {
        const open = await this.prisma.inquiry_tasks.findMany({
            where: {
                inquiry_id: inquiryId,
                is_active: true,
                name: { in: ['Block Wedding Date', 'Confirm Booking'] },
                status: { not: 'Completed' },
            },
            select: { id: true },
        });
        if (open.length === 0) return;
        const ids = open.map((task) => task.id);
        const now = new Date();
        await this.prisma.inquiry_task_subtasks.updateMany({
            where: { inquiry_task_id: { in: ids }, status: { not: 'Completed' } },
            data: { status: 'Completed', completed_at: now },
        });
        await this.prisma.inquiry_tasks.updateMany({
            where: { id: { in: ids } },
            data: { status: 'Completed', completed_at: now },
        });
    }

    private async refreshInquiryDueDates(inquiryId: number, dates: OffsetDates): Promise<void> {
        const tasks = await this.prisma.inquiry_tasks.findMany({
            where: {
                inquiry_id: inquiryId,
                is_active: true,
                task_library: { due_date_offset_reference: { in: ['booking_date', 'event_date'] } },
            },
            select: {
                id: true,
                due_date: true,
                task_library: { select: { due_date_offset_days: true, due_date_offset_reference: true } },
            },
        });
        for (const task of tasks) {
            const next = dueDateForOffset(
                task.task_library?.due_date_offset_days,
                task.task_library?.due_date_offset_reference,
                dates,
            );
            if (!next || sameUtcDay(task.due_date, next)) continue;
            await this.prisma.inquiry_tasks.update({ where: { id: task.id }, data: { due_date: next } });
        }
    }

    private async refreshProjectDueDates(projectId: number, dates: OffsetDates): Promise<void> {
        const tasks = await this.prisma.project_tasks.findMany({
            where: {
                project_id: projectId,
                is_active: true,
                task_library: { due_date_offset_reference: { in: ['booking_date', 'event_date'] } },
            },
            select: {
                id: true,
                due_date: true,
                task_library: { select: { due_date_offset_days: true, due_date_offset_reference: true } },
            },
        });
        for (const task of tasks) {
            const next = dueDateForOffset(
                task.task_library?.due_date_offset_days,
                task.task_library?.due_date_offset_reference,
                dates,
            );
            if (!next || sameUtcDay(task.due_date, next)) continue;
            await this.prisma.project_tasks.update({ where: { id: task.id }, data: { due_date: next } });
        }
    }

    private async ensurePostBookingTasks(
        projectId: number,
        brandId: number,
        packageId: number | null,
        leadCrewId: number | null,
        dates: OffsetDates,
    ): Promise<void> {
        const [library, existing] = await Promise.all([
            this.prisma.task_library.findMany({
                where: {
                    brand_id: brandId,
                    is_active: true,
                    is_task_group: false,
                    trigger_type: 'always',
                    phase: { in: [...POST_BOOKING_PHASES] },
                },
                orderBy: [{ phase: 'asc' }, { order_index: 'asc' }],
            }),
            this.prisma.project_tasks.findMany({
                where: { project_id: projectId, task_library_id: { not: null } },
                select: { task_library_id: true },
            }),
        ]);
        const existingIds = new Set(existing.flatMap((row) => row.task_library_id == null ? [] : [row.task_library_id]));
        const missing = libraryTasksToCreate(library, existingIds);
        if (missing.length === 0) return;

        const data: Prisma.project_tasksCreateManyInput[] = missing.map((task) => ({
            project_id: projectId,
            task_library_id: task.id,
            package_id: packageId,
            name: task.name,
            description: task.description,
            phase: task.phase,
            trigger_type: task.trigger_type,
            estimated_hours: task.effort_hours,
            due_date: dueDateForOffset(task.due_date_offset_days, task.due_date_offset_reference, dates),
            assigned_to_id: leadCrewId,
            order_index: task.order_index,
            pricing_type: task.pricing_type,
            fixed_price: task.fixed_price,
            hourly_rate: task.hourly_rate,
        }));
        await this.prisma.project_tasks.createMany({ data });
    }

    /** Day-of coverage for crew who are actually assigned to an activity. */
    private async ensureCoverageTasks(
        projectId: number,
        inquiryId: number | null,
        brandId: number,
        packageId: number | null,
        eventDate: Date | null,
    ): Promise<void> {
        const [library, links, existing] = await Promise.all([
            this.prisma.task_library.findMany({
                where: {
                    brand_id: brandId,
                    is_active: true,
                    is_task_group: false,
                    phase: 'Production',
                    trigger_type: 'per_activity_crew',
                },
            }),
            this.prisma.projectCrewSlotActivity.findMany({
                where: {
                    project_crew_slot: {
                        crew_id: { not: null },
                        OR: [
                            { project_id: projectId },
                            ...(inquiryId ? [{ inquiry_id: inquiryId }] : []),
                        ],
                    },
                },
                select: {
                    project_activity: { select: { id: true, name: true } },
                    project_crew_slot: { select: { crew_id: true, job_role_id: true } },
                },
            }),
            this.prisma.project_tasks.findMany({
                where: { project_id: projectId, trigger_type: 'per_activity_crew' },
                select: { trigger_context: true },
            }),
        ]);

        const assignments = links.flatMap((link) => {
            const crewId = link.project_crew_slot.crew_id;
            if (!crewId) return [];
            return [{
                activityId: link.project_activity.id,
                activityName: link.project_activity.name,
                crewId,
                jobRoleId: link.project_crew_slot.job_role_id,
            }];
        });
        const existingKeys = new Set(existing.flatMap((row) => row.trigger_context ? [row.trigger_context] : []));
        const planned = coverageTasksToCreate(library, assignments, existingKeys);
        if (planned.length === 0) return;

        await this.prisma.project_tasks.createMany({
            data: planned.map(({ task, assignment, key, name }) => ({
                project_id: projectId,
                task_library_id: task.id,
                package_id: packageId,
                name,
                description: task.description,
                phase: task.phase,
                trigger_type: task.trigger_type,
                trigger_context: key,
                estimated_hours: task.effort_hours,
                due_date: eventDate,
                assigned_to_id: assignment.crewId,
                order_index: task.order_index,
                pricing_type: task.pricing_type,
                fixed_price: task.fixed_price,
                hourly_rate: task.hourly_rate,
                resolved_job_role_id: assignment.jobRoleId,
            })),
        });
    }
}
