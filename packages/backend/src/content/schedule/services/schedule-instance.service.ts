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
    return this.prisma.projectActivity.create({
      data: {
        ...owner, project_event_day_id: dto.project_event_day_id,
        package_activity_id: dto.package_activity_id, name: dto.name,
        description: dto.description, color: dto.color, icon: dto.icon,
        start_time: dto.start_time, end_time: dto.end_time,
        duration_minutes: dto.duration_minutes, order_index: dto.order_index ?? 0, notes: dto.notes,
      },
      include: this.instanceActivityInclude,
    });
  }

  async updateProjectActivity(activityId: number, dto: UpdateProjectActivityDto) {
    const existing = await this.prisma.projectActivity.findUnique({ where: { id: activityId } });
    if (!existing) throw new NotFoundException('Project activity not found');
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
    const record = await this.prisma.projectActivityMoment.findUnique({ where: { id: momentId } });
    if (!record) throw new NotFoundException('Activity moment not found');
    return this.prisma.projectActivityMoment.delete({ where: { id: momentId } });
  }

  async reorderInstanceActivityMoments(activityId: number, momentIds: number[]) {
    const updates = momentIds.map((id, index) =>
      this.prisma.projectActivityMoment.update({ where: { id }, data: { order_index: index } }),
    );
    await this.prisma.$transaction(updates);
    return this.getInstanceActivityMoments(activityId);
  }

}
