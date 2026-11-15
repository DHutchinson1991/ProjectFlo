import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { CreateScheduleSectionDto, UpdateScheduleSectionDto } from '../dto/schedule-section.dto';

@Injectable()
export class ScheduleSectionService {
  constructor(private readonly prisma: PrismaService) {}

  async listPackageSections(packageId: number, packageEventDayId: number) {
    const day = await this.prisma.packageEventDay.findFirst({
      where: { id: packageEventDayId, package_id: packageId },
      select: { id: true },
    });
    if (!day) throw new NotFoundException('Package event day not found');
    return this.prisma.packageScheduleSection.findMany({
      where: { package_event_day_id: packageEventDayId },
      orderBy: [{ order_index: 'asc' }, { id: 'asc' }],
    });
  }

  async createPackageSection(packageId: number, packageEventDayId: number, dto: CreateScheduleSectionDto) {
    const day = await this.prisma.packageEventDay.findFirst({
      where: { id: packageEventDayId, package_id: packageId },
      select: { id: true },
    });
    if (!day) throw new NotFoundException('Package event day not found');
    const order = dto.order_index ?? await this.nextPackageOrder(packageEventDayId);
    return this.prisma.packageScheduleSection.create({
      data: {
        package_event_day_id: packageEventDayId,
        name: dto.name.trim(),
        color: dto.color,
        order_index: order,
      },
    });
  }

  async updatePackageSection(sectionId: number, dto: UpdateScheduleSectionDto) {
    const existing = await this.prisma.packageScheduleSection.findUnique({ where: { id: sectionId } });
    if (!existing) throw new NotFoundException('Section not found');
    return this.prisma.packageScheduleSection.update({
      where: { id: sectionId },
      data: {
        name: dto.name?.trim(),
        color: dto.color,
        order_index: dto.order_index,
      },
    });
  }

  async removePackageSection(sectionId: number) {
    const existing = await this.prisma.packageScheduleSection.findUnique({ where: { id: sectionId } });
    if (!existing) throw new NotFoundException('Section not found');
    return this.prisma.$transaction(async (tx) => {
      const cleared = await tx.packageActivity.updateMany({
        where: { section_id: sectionId },
        data: { section_id: null },
      });
      await tx.packageScheduleSection.delete({ where: { id: sectionId } });
      return { id: sectionId, activitiesRetained: cleared.count };
    });
  }

  async listProjectSections(projectEventDayId: number, owner: { project_id?: number; inquiry_id?: number }) {
    await this.assertProjectDay(projectEventDayId, owner);
    return this.prisma.projectScheduleSection.findMany({
      where: { project_event_day_id: projectEventDayId },
      orderBy: [{ order_index: 'asc' }, { id: 'asc' }],
    });
  }

  async createProjectSection(projectEventDayId: number, owner: { project_id?: number; inquiry_id?: number }, dto: CreateScheduleSectionDto) {
    await this.assertProjectDay(projectEventDayId, owner);
    const order = dto.order_index ?? await this.nextProjectOrder(projectEventDayId);
    return this.prisma.projectScheduleSection.create({
      data: {
        project_event_day_id: projectEventDayId,
        name: dto.name.trim(),
        color: dto.color,
        order_index: order,
      },
    });
  }

  async updateProjectSection(sectionId: number, dto: UpdateScheduleSectionDto) {
    const existing = await this.prisma.projectScheduleSection.findUnique({ where: { id: sectionId } });
    if (!existing) throw new NotFoundException('Section not found');
    return this.prisma.projectScheduleSection.update({
      where: { id: sectionId },
      data: {
        name: dto.name?.trim(),
        color: dto.color,
        order_index: dto.order_index,
      },
    });
  }

  async removeProjectSection(sectionId: number) {
    const existing = await this.prisma.projectScheduleSection.findUnique({ where: { id: sectionId } });
    if (!existing) throw new NotFoundException('Section not found');
    return this.prisma.$transaction(async (tx) => {
      const cleared = await tx.projectActivity.updateMany({
        where: { section_id: sectionId },
        data: { section_id: null },
      });
      await tx.projectScheduleSection.delete({ where: { id: sectionId } });
      return { id: sectionId, activitiesRetained: cleared.count };
    });
  }

  private async nextPackageOrder(packageEventDayId: number) {
    const last = await this.prisma.packageScheduleSection.findFirst({
      where: { package_event_day_id: packageEventDayId },
      orderBy: { order_index: 'desc' },
      select: { order_index: true },
    });
    return last ? last.order_index + 1 : 0;
  }

  private async nextProjectOrder(projectEventDayId: number) {
    const last = await this.prisma.projectScheduleSection.findFirst({
      where: { project_event_day_id: projectEventDayId },
      orderBy: { order_index: 'desc' },
      select: { order_index: true },
    });
    return last ? last.order_index + 1 : 0;
  }

  private async assertProjectDay(projectEventDayId: number, owner: { project_id?: number; inquiry_id?: number }) {
    const day = await this.prisma.projectEventDay.findFirst({
      where: { id: projectEventDayId, ...owner },
      select: { id: true },
    });
    if (!day) throw new NotFoundException('Event day not found');
  }
}

export async function assertPackageSectionOnDay(
  prisma: PrismaService,
  packageEventDayId: number,
  sectionId: number | null | undefined,
) {
  if (sectionId == null) return;
  const section = await prisma.packageScheduleSection.findUnique({
    where: { id: sectionId },
    select: { package_event_day_id: true },
  });
  if (!section || section.package_event_day_id !== packageEventDayId) {
    throw new BadRequestException('Section is not on this day');
  }
}

export async function assertProjectSectionOnDay(
  prisma: PrismaService,
  projectEventDayId: number,
  sectionId: number | null | undefined,
) {
  if (sectionId == null) return;
  const section = await prisma.projectScheduleSection.findUnique({
    where: { id: sectionId },
    select: { project_event_day_id: true },
  });
  if (!section || section.project_event_day_id !== projectEventDayId) {
    throw new BadRequestException('Section is not on this day');
  }
}
