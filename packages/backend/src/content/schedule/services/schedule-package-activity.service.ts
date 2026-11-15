import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { assertPackageSectionOnDay } from './schedule-section.service';
import {
  CreatePackageActivityDto,
  UpdatePackageActivityDto,
  CreatePackageActivityMomentDto,
  UpdatePackageActivityMomentDto,
  BulkCreatePackageActivityMomentsDto,
} from '../dto';
import { coverageKeysFromCategories, dayEquipmentKeys, defaultCoverageSlots, safeCrewAssignments, timesOverlap } from '../coverage-defaults';
import { suggestMissingMoments } from '../moment-suggestions';
import { momentTemplatesForPackage } from '../moment-template-source';

@Injectable()
export class SchedulePackageActivityService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Package Activities ──────────────────────────────────────────────

  async getPackageActivities(packageId: number) {
    return this.prisma.packageActivity.findMany({
      where: { package_id: packageId },
      include: {
        package_event_day: { include: { event_day: true } },
        scene_schedules: { include: { scene: true, package_film: { include: { film: true } } } },
        crew_slot_assignments: { include: { package_crew_slot: { include: { crew: { include: { contact: true } }, job_role: true, equipment: { include: { equipment: true } } } } } },
        moments: {
          orderBy: { order_index: 'asc' },
          include: {
            actions: {
              include: { subject_role: { select: { id: true, role_name: true } } },
              orderBy: { order_index: 'asc' },
            },
          },
        },
        section: { select: { id: true, name: true, order_index: true, color: true } },
      },
      orderBy: [{ package_event_day_id: 'asc' }, { order_index: 'asc' }],
    });
  }

  async getPackageActivitiesByDay(packageId: number, packageEventDayId: number) {
    return this.prisma.packageActivity.findMany({
      where: { package_id: packageId, package_event_day_id: packageEventDayId },
      include: {
        scene_schedules: { include: { scene: true, package_film: { include: { film: true } } } },
        crew_slot_assignments: { include: { package_crew_slot: { include: { crew: { include: { contact: true } }, job_role: true, equipment: { include: { equipment: true } } } } } },
        moments: {
          orderBy: { order_index: 'asc' },
          include: {
            actions: {
              include: { subject_role: { select: { id: true, role_name: true } } },
              orderBy: { order_index: 'asc' },
            },
          },
        },
        section: { select: { id: true, name: true, order_index: true, color: true } },
      },
      orderBy: { order_index: 'asc' },
    });
  }

  async createPackageActivity(packageId: number, dto: CreatePackageActivityDto) {
    const ped = await this.prisma.packageEventDay.findFirst({
      where: { id: dto.package_event_day_id, package_id: packageId },
      include: { event_day: true },
    });
    if (!ped) throw new NotFoundException('Package event day not found');

    const existing = await this.prisma.packageActivity.findMany({
      where: { package_id: packageId, package_event_day_id: dto.package_event_day_id },
      orderBy: { order_index: 'desc' },
      take: 1,
    });
    const nextOrder = existing.length > 0 ? existing[0].order_index + 1 : 0;
    await assertPackageSectionOnDay(this.prisma, dto.package_event_day_id, dto.section_id);

    const activity = await this.prisma.packageActivity.create({
      data: {
        package_id: packageId, package_event_day_id: dto.package_event_day_id,
        name: dto.name, description: dto.description, location_label: dto.location_label,
        color: dto.color, icon: dto.icon,
        start_time: dto.start_time, end_time: dto.end_time,
        duration_minutes: dto.duration_minutes, order_index: dto.order_index ?? nextOrder,
        section_id: dto.section_id ?? undefined,
      },
      include: { package_event_day: { include: { event_day: true } }, moments: { orderBy: { order_index: 'asc' } } },
    });

    await this._seedNewActivity(packageId, activity.id, dto.name, dto.start_time, dto.duration_minutes);
    await this._autoAssignSubjectsToActivity(packageId, ped.event_day_template_id, activity.id);
    await this._autoAssignLocationSlotsToActivity(packageId, ped.event_day_template_id, activity.id);

    return this.prisma.packageActivity.findUnique({
      where: { id: activity.id },
      include: {
        package_event_day: { include: { event_day: true } },
        moments: { orderBy: { order_index: 'asc' } },
        crew_slot_assignments: { include: { package_crew_slot: { include: { crew: { include: { contact: true } }, job_role: true } } } },
        subject_assignments: { include: { package_day_subject: { include: { role_template: true } } } },
        location_assignments: { include: { package_location_slot: true } },
      },
    });
  }

  private _isAllSubjectsActivity(name: string): boolean {
    const n = name.toLowerCase();
    return n.includes('ceremony') || n.includes('reception');
  }

  private async _autoAssignSubjectsToActivity(packageId: number, eventDayTemplateId: number, activityId: number) {
    const subjects = await this.prisma.packageDaySubject.findMany({
      where: { package_id: packageId, event_day_template_id: eventDayTemplateId },
      select: { id: true },
    });
    if (subjects.length === 0) return;
    await this.prisma.packageDaySubjectActivity.createMany({
      data: subjects.map((s) => ({ package_day_subject_id: s.id, package_activity_id: activityId })),
      skipDuplicates: true,
    });
  }

  private async _autoAssignLocationSlotsToActivity(packageId: number, eventDayTemplateId: number, activityId: number) {
    // If the activity has a location_label, find-or-create a matching space slot
    const activity = await this.prisma.packageActivity.findUnique({
      where: { id: activityId },
      select: { location_label: true },
    });

    if (activity?.location_label) {
      // Try to find a space slot with a matching label
      let matchingSpace = await this.prisma.packageSpaceSlot.findFirst({
        where: { package_id: packageId, event_day_template_id: eventDayTemplateId, label: activity.location_label },
      });

      if (!matchingSpace) {
        // Create a new space slot with this label
        matchingSpace = await this.prisma.packageSpaceSlot.create({
          data: { package_id: packageId, event_day_template_id: eventDayTemplateId, label: activity.location_label },
        });
      }

      // Assign the activity to the matching space slot
      await this.prisma.spaceActivityAssignment.createMany({
        data: [{ package_space_slot_id: matchingSpace.id, package_activity_id: activityId }],
        skipDuplicates: true,
      });
      return;
    }

    // Fallback: only auto-assign to location slot when there is exactly one slot
    const slots = await this.prisma.packageLocationSlot.findMany({
      where: { package_id: packageId, event_day_template_id: eventDayTemplateId },
      select: { id: true },
    });
    if (slots.length !== 1) return;
    await this.prisma.locationActivityAssignment.createMany({
      data: slots.map((s) => ({ package_location_slot_id: s.id, package_activity_id: activityId })),
      skipDuplicates: true,
    });
  }

  async updatePackageActivity(activityId: number, dto: UpdatePackageActivityDto) {
    const existing = await this.prisma.packageActivity.findUnique({ where: { id: activityId } });
    if (!existing) throw new NotFoundException('Package activity not found');
    await assertPackageSectionOnDay(this.prisma, existing.package_event_day_id, dto.section_id);

    return this.prisma.packageActivity.update({
      where: { id: activityId },
      data: dto,
      include: {
        package_event_day: { include: { event_day: true } },
        scene_schedules: { include: { scene: true, package_film: { include: { film: true } } } },
        crew_slot_assignments: { include: { package_crew_slot: { include: { crew: { include: { contact: true } }, job_role: true } } } },
      },
    });
  }

  async deletePackageActivity(activityId: number) {
    const existing = await this.prisma.packageActivity.findUnique({ where: { id: activityId } });
    if (!existing) throw new NotFoundException('Package activity not found');
    return this.prisma.packageActivity.delete({ where: { id: activityId } });
  }

  async reorderPackageActivities(packageId: number, packageEventDayId: number, activityIds: number[]) {
    const updates = activityIds.map((id, idx) =>
      this.prisma.packageActivity.updateMany({
        where: { id, package_id: packageId, package_event_day_id: packageEventDayId },
        data: { order_index: idx },
      }),
    );
    await Promise.all(updates);
    return this.getPackageActivitiesByDay(packageId, packageEventDayId);
  }

  // ─── Package Activity Moments ────────────────────────────────────────

  async getActivityMoments(activityId: number) {
    const activity = await this.prisma.packageActivity.findUnique({ where: { id: activityId } });
    if (!activity) throw new NotFoundException('Package activity not found');
    return this.prisma.packageActivityMoment.findMany({
      where: { package_activity_id: activityId },
      orderBy: { order_index: 'asc' },
    });
  }

  async createActivityMoment(activityId: number, dto: CreatePackageActivityMomentDto) {
    const activity = await this.prisma.packageActivity.findUnique({ where: { id: activityId } });
    if (!activity) throw new NotFoundException('Package activity not found');

    const existing = await this.prisma.packageActivityMoment.findMany({
      where: { package_activity_id: activityId },
      orderBy: { order_index: 'desc' },
      take: 1,
    });
    const nextOrder = existing.length > 0 ? existing[0].order_index + 1 : 0;

    return this.prisma.packageActivityMoment.create({
      data: {
        package_activity_id: activityId, name: dto.name,
        order_index: dto.order_index ?? nextOrder, duration_seconds: dto.duration_seconds ?? 60,
        is_required: dto.is_required ?? true, notes: dto.notes,
      },
    });
  }

  async bulkCreateActivityMoments(activityId: number, dto: BulkCreatePackageActivityMomentsDto) {
    const activity = await this.prisma.packageActivity.findUnique({ where: { id: activityId } });
    if (!activity) throw new NotFoundException('Package activity not found');

    const existing = await this.prisma.packageActivityMoment.findMany({
      where: { package_activity_id: activityId },
      orderBy: { order_index: 'desc' },
      take: 1,
    });
    const startOrder = existing.length > 0 ? existing[0].order_index + 1 : 0;

    const data = dto.moments.map((m, idx) => ({
      package_activity_id: activityId, name: m.name,
      order_index: m.order_index ?? startOrder + idx, duration_seconds: m.duration_seconds ?? 60,
      is_required: m.is_required ?? true, notes: m.notes,
    }));
    await this.prisma.packageActivityMoment.createMany({ data });

    return this.prisma.packageActivityMoment.findMany({
      where: { package_activity_id: activityId },
      orderBy: { order_index: 'asc' },
    });
  }

  async updateActivityMoment(momentId: number, dto: UpdatePackageActivityMomentDto) {
    const existing = await this.prisma.packageActivityMoment.findUnique({ where: { id: momentId } });
    if (!existing) throw new NotFoundException('Activity moment not found');
    return this.prisma.packageActivityMoment.update({ where: { id: momentId }, data: dto });
  }

  async deleteActivityMoment(momentId: number) {
    const { removePackageMoment } = await import('../../coverage/moment-lifecycle.service');
    return removePackageMoment(this.prisma, momentId);
  }

  async reorderActivityMoments(activityId: number, momentIds: number[]) {
    const updates = momentIds.map((id, idx) =>
      this.prisma.packageActivityMoment.updateMany({
        where: { id, package_activity_id: activityId },
        data: { order_index: idx },
      }),
    );
    await Promise.all(updates);
    return this.prisma.packageActivityMoment.findMany({
      where: { package_activity_id: activityId },
      orderBy: { order_index: 'asc' },
    });
  }

  async previewMissingMoments(packageId: number) {
    const templateSet = await momentTemplatesForPackage(this.prisma, packageId);
    const activities = await this.prisma.packageActivity.findMany({
      where: { package_id: packageId },
      select: { id: true, name: true, moments: { select: { name: true, removed_at: true } } },
      orderBy: { order_index: 'asc' },
    });
    return {
      source: templateSet.source,
      activities: suggestMissingMoments(
        activities.map((activity) => ({
          id: activity.id,
          name: activity.name,
          moments: activity.moments.map((moment) => ({ name: moment.name, removed: Boolean(moment.removed_at) })),
        })),
        templateSet.templates,
        templateSet.activityNames,
      ).map((row) => ({
        ...row,
        unchangedMoments: row.unchanged,
        willAdd: row.add.map((moment) => moment.name),
        stays: row.existing,
      })),
    };
  }

  async applyMissingMoments(packageId: number) {
    const preview = await this.previewMissingMoments(packageId);
    let created = 0;
    for (const activity of preview.activities) {
      const source = activity.add;
      if (source.length === 0) continue;
      const last = await this.prisma.packageActivityMoment.findFirst({
        where: { package_activity_id: activity.activityId },
        orderBy: { order_index: 'desc' },
        select: { order_index: true },
      });
      let order = last ? last.order_index + 1 : 0;
      for (const moment of source) {
        await this.prisma.packageActivityMoment.create({
          data: {
            package_activity_id: activity.activityId,
            name: moment.name,
            description: moment.description,
            duration_seconds: moment.durationSeconds,
            order_index: order,
          },
        });
        order += 1;
        created += 1;
      }
    }
    return { created };
  }

  private async _seedNewActivity(
    packageId: number,
    activityId: number,
    name: string,
    startTime?: string | null,
    durationMinutes?: number | null,
  ) {
    const templateSet = await momentTemplatesForPackage(this.prisma, packageId);
    const filmed = templateSet.templates.some((template) => template.activityName.trim().toLowerCase() === name.trim().toLowerCase());
    const [suggestion] = suggestMissingMoments([{ id: activityId, name, moments: [] }], templateSet.templates, templateSet.activityNames);
    if (suggestion && suggestion.add.length > 0) {
      await this.prisma.packageActivityMoment.createMany({
        data: suggestion.add.map((moment, index) => ({
          package_activity_id: activityId,
          name: moment.name,
          description: moment.description,
          duration_seconds: moment.durationSeconds,
          order_index: index,
        })),
      });
    }
    const activity = await this.prisma.packageActivity.findUnique({
      where: { id: activityId },
      select: { package_event_day_id: true },
    });
    if (!activity) return;
    const [crewKit, others, daySlots, pkg] = await Promise.all([
      this.prisma.packageCrewSlotEquipment.findMany({
        where: { package_crew_slot: { package_id: packageId, package_event_day_id: activity.package_event_day_id } },
        select: { equipment: { select: { category: true } } },
      }),
      this.prisma.packageActivity.findMany({
        where: { package_event_day_id: activity.package_event_day_id, id: { not: activityId } },
        select: {
          start_time: true,
          duration_minutes: true,
          coverage_slots: true,
          crew_slot_assignments: { select: { package_crew_slot_id: true } },
        },
      }),
      this.prisma.packageCrewSlot.findMany({
        where: { package_id: packageId, package_event_day_id: activity.package_event_day_id, job_role: { on_site: true } },
        select: { id: true, job_role: { select: { name: true } } },
      }),
      this.prisma.service_packages.findUnique({ where: { id: packageId }, select: { contents: true } }),
    ]);
    const fromCrew = coverageKeysFromCategories(crewKit.map((row) => row.equipment.category));
    const fromDay = dayEquipmentKeys(pkg?.contents, activity.package_event_day_id);
    const cameras = fromDay.cameras.length ? fromDay.cameras : fromCrew.cameras;
    const microphones = fromDay.microphones.length ? fromDay.microphones : fromCrew.microphones;
    const overlapping = others.filter((other) => timesOverlap(startTime, durationMinutes, other.start_time, other.duration_minutes));
    const slots = defaultCoverageSlots({
      filmed,
      cameras,
      microphones,
      timed: Boolean(startTime && durationMinutes && durationMinutes > 0),
      usedCameras: overlapping.flatMap((other) => other.coverage_slots.filter((slot) => /^camera-\d+$/i.test(slot))),
      usedMicrophones: overlapping.flatMap((other) => other.coverage_slots.filter((slot) => /^audio-\d+$/i.test(slot))),
    });
    if (slots.length > 0) {
      await this.prisma.packageActivity.update({ where: { id: activityId }, data: { coverage_slots: slots } });
    }
    const timed = Boolean(startTime && durationMinutes && durationMinutes > 0);
    const crewIds = safeCrewAssignments({
      filmed,
      timed,
      slots: daySlots.map((slot) => ({ id: slot.id, role: slot.job_role.name })),
      usedSlotIds: overlapping.flatMap((other) => other.crew_slot_assignments.map((link) => link.package_crew_slot_id)),
    });
    if (crewIds.length > 0) {
      await this.prisma.packageCrewSlotActivity.createMany({
        data: crewIds.map((slotId) => ({ package_crew_slot_id: slotId, package_activity_id: activityId })),
        skipDuplicates: true,
      });
    }
  }
}
