import { Inject, Injectable, Logger, NotFoundException, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { ProjectPackageCloneService } from '../../../workflow/projects/project-package-clone.service';
import { WeddingSyncService } from '../../../workflow/projects/wedding-sync.service';
import {
  InstanceOwner,
  CreateProjectEventDayDto,
  CreateProjectActivityDto,
  UpdateProjectActivityDto,
  CreateInstanceActivityMomentDto,
  UpdateInstanceActivityMomentDto,
  UpdateProjectEventDayDto,
} from '../dto';
import { resolveReadableScheduleOwner } from '../resolve-schedule-owner';
import { assertProjectSectionOnDay } from './schedule-section.service';
import { coverageKeysFromCategories, dayEquipmentKeys, defaultCoverageSlots, safeCrewAssignments, timesOverlap } from '../coverage-defaults';
import { suggestMissingMoments } from '../moment-suggestions';
import { momentTemplatesForPackage } from '../moment-template-source';

@Injectable()
export class ScheduleInstanceService {
  private readonly logger = new Logger(ScheduleInstanceService.name);
  private readonly ensuring = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => ProjectPackageCloneService))
    private readonly packageClone: ProjectPackageCloneService,
    @Inject(forwardRef(() => WeddingSyncService))
    private readonly weddingSync: WeddingSyncService,
  ) {}

  // ─── Instance Event Days ─────────────────────────────────────────────

  async getInstanceEventDays(owner: InstanceOwner) {
    await this.ensureWeddingDay(owner);
    const readable = await resolveReadableScheduleOwner(this.prisma, owner);
    return this.prisma.projectEventDay.findMany({
      where: { ...readable },
      include: {
        event_day_template: true,
        activities: { orderBy: { order_index: 'asc' } },
        day_crew_slots: { orderBy: { order_index: 'asc' } },
        subjects: { orderBy: { order_index: 'asc' } },
        location_slots: { orderBy: { location_number: 'asc' } },
      },
      orderBy: { order_index: 'asc' },
    });
  }

  /** A selected package with no days still gets the Wedding Day, once. */
  private async ensureWeddingDay(owner: InstanceOwner): Promise<void> {
    const key = owner.inquiry_id ? `inquiry:${owner.inquiry_id}` : `project:${owner.project_id}`;
    if (this.ensuring.has(key)) return;

    const readable = await resolveReadableScheduleOwner(this.prisma, owner);
    const existing = await this.prisma.projectEventDay.count({ where: readable });
    if (existing > 0) return;

    const inquiryId = owner.inquiry_id ?? await this.inquiryIdForProject(owner.project_id);
    if (!inquiryId) return;

    const inquiry = await this.prisma.inquiries.findUnique({
      where: { id: inquiryId },
      select: { selected_package_id: true, source_package_id: true },
    });
    const projectPackage = owner.project_id
      ? await this.prisma.projects.findUnique({
          where: { id: owner.project_id },
          select: { source_package_id: true },
        })
      : null;
    if (!inquiry?.selected_package_id && !inquiry?.source_package_id && !projectPackage?.source_package_id) return;

    this.ensuring.add(key);
    try {
      if (inquiry?.selected_package_id || inquiry?.source_package_id) {
        await this.packageClone.syncInquiryScheduleFromPackage(inquiryId);
      } else if (owner.project_id) {
        await this.packageClone.syncProjectScheduleFromPackage(owner.project_id);
      }
      await this.safeStamp(inquiryId);
    } catch (error) {
      this.logger.warn(
        `Could not build the wedding day for inquiry ${inquiryId}: ${error instanceof Error ? error.message : error}`,
      );
    } finally {
      this.ensuring.delete(key);
    }
  }

  private async safeStamp(inquiryId: number | null): Promise<void> {
    if (!inquiryId) return;
    try {
      await this.weddingSync.stampSchedule(inquiryId);
    } catch (error) {
      this.logger.warn(
        `Could not stamp the wedding day for inquiry ${inquiryId}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private async inquiryIdForProject(projectId?: number): Promise<number | null> {
    if (!projectId) return null;
    const project = await this.prisma.projects.findUnique({
      where: { id: projectId },
      select: { inquiry_id: true },
    });
    return project?.inquiry_id ?? null;
  }

  async createInstanceEventDay(owner: InstanceOwner, dto: CreateProjectEventDayDto) {
    return this.prisma.projectEventDay.create({
      data: {
        ...owner, event_day_template_id: dto.event_day_template_id,
        name: dto.name, date: new Date(dto.date), start_time: dto.start_time,
        end_time: dto.end_time, order_index: dto.order_index ?? 0, notes: dto.notes,
      },
      include: { event_day_template: true },
    });
  }

  async updateProjectEventDay(eventDayId: number, dto: UpdateProjectEventDayDto) {
    return this.prisma.projectEventDay.update({
      where: { id: eventDayId },
      data: { ...dto, date: dto.date ? new Date(dto.date) : undefined },
      include: { event_day_template: true },
    });
  }

  async deleteProjectEventDay(eventDayId: number) {
    return this.prisma.projectEventDay.delete({ where: { id: eventDayId } });
  }

  // ─── Instance Activities ─────────────────────────────────────────────

  private readonly instanceActivityInclude = {
    package_activity: true,
    section: { select: { id: true, name: true, order_index: true, color: true } },
    moments: { orderBy: { order_index: 'asc' as const } },
    crew_slot_assignments: true,
    subject_assignments: true,
    location_assignments: true,
    scene_schedules: true,
  };

  async getInstanceActivities(owner: InstanceOwner, projectEventDayId: number) {
    const readable = await resolveReadableScheduleOwner(this.prisma, owner);
    return this.prisma.projectActivity.findMany({
      where: { ...readable, project_event_day_id: projectEventDayId },
      include: this.instanceActivityInclude,
      orderBy: { order_index: 'asc' },
    });
  }

  async getInstanceAllActivities(owner: InstanceOwner) {
    const readable = await resolveReadableScheduleOwner(this.prisma, owner);
    return this.prisma.projectActivity.findMany({
      where: { ...readable },
      include: this.instanceActivityInclude,
      orderBy: [{ project_event_day_id: 'asc' }, { order_index: 'asc' }],
    });
  }

  async createInstanceActivity(owner: InstanceOwner, dto: CreateProjectActivityDto) {
    await assertProjectSectionOnDay(this.prisma, dto.project_event_day_id, dto.section_id);
    const created = await this.prisma.projectActivity.create({
      data: {
        ...owner, project_event_day_id: dto.project_event_day_id,
        package_activity_id: dto.package_activity_id, name: dto.name,
        description: dto.description, color: dto.color, icon: dto.icon,
        start_time: dto.start_time, end_time: dto.end_time,
        duration_minutes: dto.duration_minutes, order_index: dto.order_index ?? 0, notes: dto.notes,
        section_id: dto.section_id ?? undefined,
      },
    });
    await this._seedNewActivity(owner, created.id, dto.name, dto.start_time, dto.duration_minutes);
    return this.prisma.projectActivity.findUnique({
      where: { id: created.id },
      include: this.instanceActivityInclude,
    });
  }

  async updateProjectActivity(activityId: number, dto: UpdateProjectActivityDto) {
    const existing = await this.prisma.projectActivity.findUnique({ where: { id: activityId } });
    if (!existing) throw new NotFoundException('Project activity not found');
    await assertProjectSectionOnDay(this.prisma, existing.project_event_day_id, dto.section_id);
    return this.prisma.projectActivity.update({
      where: { id: activityId }, data: dto, include: { package_activity: true },
    });
  }

  async deleteProjectActivity(activityId: number) {
    const existing = await this.prisma.projectActivity.findUnique({ where: { id: activityId } });
    if (!existing) throw new NotFoundException('Project activity not found');
    return this.prisma.projectActivity.delete({ where: { id: activityId } });
  }

  // ─── Instance Activity Moments ───────────────────────────────────────

  private readonly instanceMomentInclude = { project_activity: true };

  async getInstanceActivityMoments(activityId: number) {
    return this.prisma.projectActivityMoment.findMany({
      where: { project_activity_id: activityId },
      include: this.instanceMomentInclude,
      orderBy: { order_index: 'asc' },
    });
  }

  async createInstanceActivityMoment(owner: InstanceOwner, dto: CreateInstanceActivityMomentDto) {
    const existing = await this.prisma.projectActivityMoment.findMany({
      where: { project_activity_id: dto.project_activity_id },
      orderBy: { order_index: 'desc' }, take: 1,
    });
    const nextOrder = existing.length > 0 ? existing[0].order_index + 1 : 0;

    return this.prisma.projectActivityMoment.create({
      data: {
        ...owner, project_activity_id: dto.project_activity_id, name: dto.name,
        description: dto.description,
        order_index: dto.order_index ?? nextOrder, duration_seconds: dto.duration_seconds ?? 60,
        is_required: dto.is_required ?? true, notes: dto.notes,
      },
      include: this.instanceMomentInclude,
    });
  }

  async updateInstanceActivityMoment(momentId: number, dto: UpdateInstanceActivityMomentDto) {
    const record = await this.prisma.projectActivityMoment.findUnique({ where: { id: momentId } });
    if (!record) throw new NotFoundException('Activity moment not found');
    return this.prisma.projectActivityMoment.update({
      where: { id: momentId }, data: dto, include: this.instanceMomentInclude,
    });
  }

  async deleteInstanceActivityMoment(momentId: number) {
    const { removeProjectMoment } = await import('../../coverage/moment-lifecycle.service');
    return removeProjectMoment(this.prisma, momentId);
  }

  async reorderInstanceActivityMoments(activityId: number, momentIds: number[]) {
    const updates = momentIds.map((id, index) =>
      this.prisma.projectActivityMoment.update({ where: { id }, data: { order_index: index } }),
    );
    await this.prisma.$transaction(updates);
    return this.getInstanceActivityMoments(activityId);
  }

  async previewMissingMoments(owner: InstanceOwner) {
    const packageId = await this.packageIdFor(owner);
    const templateSet = packageId
      ? await momentTemplatesForPackage(this.prisma, packageId)
      : { source: { versionId: null, status: 'NONE' as const, name: null, eventCategory: null }, activityNames: [], templates: [] };
    const activities = await this.prisma.projectActivity.findMany({
      where: owner,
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

  async applyMissingMoments(owner: InstanceOwner) {
    const preview = await this.previewMissingMoments(owner);
    let created = 0;
    for (const activity of preview.activities) {
      if (activity.add.length === 0) continue;
      const last = await this.prisma.projectActivityMoment.findFirst({
        where: { project_activity_id: activity.activityId },
        orderBy: { order_index: 'desc' },
        select: { order_index: true },
      });
      let order = last ? last.order_index + 1 : 0;
      for (const moment of activity.add) {
        await this.prisma.projectActivityMoment.create({
          data: {
            ...owner,
            project_activity_id: activity.activityId,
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

  private async packageIdFor(owner: InstanceOwner): Promise<number | null> {
    if (owner.inquiry_id) {
      const row = await this.prisma.inquiries.findUnique({
        where: { id: owner.inquiry_id },
        select: { source_package_id: true, selected_package_id: true },
      });
      return row?.source_package_id ?? row?.selected_package_id ?? null;
    }
    const row = await this.prisma.projects.findUnique({
      where: { id: owner.project_id },
      select: { source_package_id: true },
    });
    return row?.source_package_id ?? null;
  }

  private async _seedNewActivity(
    owner: InstanceOwner,
    activityId: number,
    name: string,
    startTime?: string | null,
    durationMinutes?: number | null,
  ) {
    const packageId = await this.packageIdFor(owner);
    const templateSet = packageId
      ? await momentTemplatesForPackage(this.prisma, packageId)
      : { source: { versionId: null, status: 'NONE' as const, name: null, eventCategory: null }, activityNames: [] as string[], templates: [] };
    const filmed = templateSet.templates.some((template) => template.activityName.trim().toLowerCase() === name.trim().toLowerCase());
    const [suggestion] = suggestMissingMoments([{ id: activityId, name, moments: [] }], templateSet.templates, templateSet.activityNames);
    if (suggestion && suggestion.add.length > 0) {
      await this.prisma.projectActivityMoment.createMany({
        data: suggestion.add.map((moment, index) => ({
          ...owner,
          project_activity_id: activityId,
          name: moment.name,
          description: moment.description,
          duration_seconds: moment.durationSeconds,
          order_index: index,
        })),
      });
    }
    const activity = await this.prisma.projectActivity.findUnique({
      where: { id: activityId },
      select: { project_event_day_id: true },
    });
    if (!activity) return;
    const [crewKit, others, daySlots, contents] = await Promise.all([
      this.prisma.projectCrewSlotEquipment.findMany({
        where: { project_crew_slot: { project_event_day_id: activity.project_event_day_id } },
        select: { equipment: { select: { category: true } } },
      }),
      this.prisma.projectActivity.findMany({
        where: { project_event_day_id: activity.project_event_day_id, id: { not: activityId } },
        select: {
          start_time: true,
          duration_minutes: true,
          coverage_slots: true,
          crew_slot_assignments: { select: { project_crew_slot_id: true } },
        },
      }),
      this.prisma.projectCrewSlot.findMany({
        where: { project_event_day_id: activity.project_event_day_id, job_role: { on_site: true } },
        select: { id: true, job_role: { select: { name: true } } },
      }),
      this.contentsFor(owner),
    ]);
    const fromCrew = coverageKeysFromCategories(crewKit.map((row) => row.equipment.category));
    const fromDay = dayEquipmentKeys(contents, activity.project_event_day_id);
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
      await this.prisma.projectActivity.update({ where: { id: activityId }, data: { coverage_slots: slots } });
    }
    const timed = Boolean(startTime && durationMinutes && durationMinutes > 0);
    const crewIds = safeCrewAssignments({
      filmed,
      timed,
      slots: daySlots.map((slot) => ({ id: slot.id, role: slot.job_role.name })),
      usedSlotIds: overlapping.flatMap((other) => other.crew_slot_assignments.map((link) => link.project_crew_slot_id)),
    });
    if (crewIds.length > 0) {
      await this.prisma.projectCrewSlotActivity.createMany({
        data: crewIds.map((slotId) => ({ project_crew_slot_id: slotId, project_activity_id: activityId })),
        skipDuplicates: true,
      });
    }
  }

  private async contentsFor(owner: InstanceOwner): Promise<unknown> {
    if (owner.inquiry_id) {
      const row = await this.prisma.inquiries.findUnique({
        where: { id: owner.inquiry_id },
        select: { package_contents_snapshot: true, source_package_id: true, selected_package_id: true },
      });
      const nested = this.contentsOf(row?.package_contents_snapshot);
      if (nested) return nested;
      const packageId = row?.source_package_id ?? row?.selected_package_id;
      if (!packageId) return null;
      const pkg = await this.prisma.service_packages.findUnique({ where: { id: packageId }, select: { contents: true } });
      return pkg?.contents ?? null;
    }
    const row = await this.prisma.projects.findUnique({
      where: { id: owner.project_id },
      select: { package_contents_snapshot: true },
    });
    return this.contentsOf(row?.package_contents_snapshot);
  }

  private contentsOf(snapshot: unknown): unknown {
    if (!snapshot || typeof snapshot !== 'object') return null;
    if ('day_equipment' in snapshot) return snapshot;
    if ('contents' in snapshot) return (snapshot as { contents: unknown }).contents;
    return null;
  }

}
