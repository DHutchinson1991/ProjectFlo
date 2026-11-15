import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PlanningStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { CreatePackageDto } from './dto/create-package.dto';
import { UpdatePackageDto } from './dto/update-package.dto';
import { ensurePackageDeliverables, toDeliverableRow } from './services/package-deliverable-rows';
import {
  ensurePackageFilmsFromContents,
  remapPackageFilmContents,
} from './services/ensure-package-films';

@Injectable()
export class PackagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricingService: PricingService,
  ) {}

  async create(brandId: number, createDto: CreatePackageDto) {
    return this.prisma.service_packages.create({
      data: {
        ...createDto,
        brand_id: brandId,
        contents: createDto.contents || {},
      },
    });
  }

  async findAll(brandId: number, userId?: number) {
    const packages = await this.prisma.service_packages.findMany({
      where: { brand_id: brandId },
      orderBy: [{ offer_order: 'asc' }, { id: 'asc' }],
      include: {
        package_template: true,
        workflow_template: { select: { id: true, name: true, is_default: true } },
        package_films: {
          select: {
            id: true,
            order_index: true,
            film: {
              select: {
                id: true,
                name: true,
                film_type: true,
                target_duration_min: true,
                target_duration_max: true,
                scenes: {
                  select: { duration_seconds: true },
                },
                _count: { select: { scenes: true } },
              },
            },
          },
          orderBy: { order_index: 'asc' },
        },
        _count: {
          select: {
            package_event_days: true,
            package_location_slots: true,
          },
        },
        package_crew_slots: {
          select: {
            crew_id: true,
            equipment: {
              select: { equipment: { select: { category: true } } },
            },
          },
        },
        source_day_blueprint: {
          select: {
            id: true,
            key: true,
            display_name: true,
            event_category: true,
            latest_published_version_id: true,
          },
        },
        source_day_blueprint_version: {
          select: { id: true, version_number: true, status: true, published_at: true },
        },
      },
    });

    // Fetch package guest count from the dedicated Guests subject rows.
    // Use the max headcount across days so multi-day packages do not double count.
    const packageIds = packages.map(p => p.id);
    const guestSubjects = packageIds.length
      ? await this.prisma.packageDaySubject.findMany({
          where: {
            package_id: { in: packageIds },
            OR: [
              { name: { equals: 'Guests', mode: 'insensitive' } },
              { role_template: { is: { role_name: { equals: 'Guests', mode: 'insensitive' } } } },
            ],
          },
          select: { package_id: true, count: true },
        })
      : [];

    const guestCountMap = new Map<number, number>();
    for (const s of guestSubjects) {
      const existing = guestCountMap.get(s.package_id) ?? 0;
      guestCountMap.set(s.package_id, Math.max(existing, s.count ?? 0));
    }

    // Compute counts from the lightweight crew slot data, then fetch pricing via PricingService
    const baseMapped = packages.map(({ package_crew_slots, ...pkg }) => {
      const uniqueCrew = new Set<number>();
      let cameraCount = 0;
      let audioCount = 0;
      for (const op of package_crew_slots) {
        if (op.crew_id) uniqueCrew.add(op.crew_id);
        for (const eq of op.equipment) {
          if (eq.equipment.category === 'CAMERA') cameraCount++;
          else if (eq.equipment.category === 'AUDIO') audioCount++;
        }
      }
      const blueprint_update_available =
        pkg.source_day_blueprint_id !== null &&
        pkg.source_day_blueprint_version_id !== null &&
        pkg.source_day_blueprint !== null &&
        pkg.source_day_blueprint.latest_published_version_id !== null &&
        pkg.source_day_blueprint.latest_published_version_id !== pkg.source_day_blueprint_version_id;
      return {
        ...pkg,
        category: pkg.event_category ?? null,
        _equipmentCounts: { cameras: cameraCount, audio: audioCount },
        _crewCount: uniqueCrew.size,
        typical_guest_count: guestCountMap.get(pkg.id) ?? null,
        blueprint_update_available,
      };
    });

    // If userId is available, fetch authoritative pricing from PricingService (bracket-aware + task costs)
    if (userId) {
      const pricingResults = await Promise.allSettled(
        baseMapped.map(pkg => this.pricingService.estimatePackagePrice(pkg.id, brandId, userId)),
      );
      return baseMapped.map((pkg, i) => {
        const result = pricingResults[i];
        if (result.status === 'fulfilled') {
          const p = result.value;
          return {
            ...pkg,
            _totalCrewCost: p.summary.crewCost,
            _totalEquipmentCost: p.summary.equipmentCost,
            _taskCost: p.summary.taskCost,
            _deliverablesCost: p.summary.deliverablesCost,
            _totalCost: p.summary.subtotal,
            _tax: p.tax,
            _crewHours: p.crew.totalHours,
            _taskHours: p.tasks.totalHours,
            _taskCount: p.tasks.totalTasks,
          };
        }
        // Pricing failed for this package — return 0 costs
        return { ...pkg, ...emptyPrice(), _crewHours: 0, _taskHours: 0, _taskCount: 0 };
      });
    }

    // No userId — return without pricing (backwards-compatible)
    return baseMapped.map(pkg => ({
      ...pkg,
      ...emptyPrice(),
    }));
  }

  async findOne(id: number, brandId: number) {
    const pkg = await this.prisma.service_packages.findFirst({
      where: { id, brand_id: brandId },
      include: {
        package_template: true,
        workflow_template: {
          select: {
            id: true,
            name: true,
            description: true,
            is_default: true,
            is_active: true,
            _count: { select: { workflow_template_tasks: true } },
          },
        },
        source_day_blueprint: {
          select: {
            id: true,
            key: true,
            display_name: true,
            event_category: true,
            latest_published_version_id: true,
          },
        },
        source_day_blueprint_version: {
          select: { id: true, version_number: true, status: true, published_at: true },
        },
        day_blueprint_usages: {
          where: { is_current: false },
          select: { id: true, is_current: true },
          take: 1,
        },
      },
    });
    if (!pkg) throw new NotFoundException('Service Package not found');

    // Derive a convenience flag: blueprint_update_available = package was created from a
    // blueprint, the latest published version differs from what was snapshotted, and the
    // usage row was already flipped to is_current=false by the publish hook.
    const blueprint_update_available =
      pkg.source_day_blueprint_id !== null &&
      pkg.source_day_blueprint_version_id !== null &&
      pkg.source_day_blueprint !== null &&
      pkg.source_day_blueprint.latest_published_version_id !== null &&
      pkg.source_day_blueprint.latest_published_version_id !== pkg.source_day_blueprint_version_id;

    return { ...pkg, blueprint_update_available };
  }

  /**
   * Inquiries / projects / template / blueprint lineage for the package-links popover.
   */
  async findTraceability(id: number, brandId: number) {
    const pkg = await this.prisma.service_packages.findFirst({
      where: { id, brand_id: brandId },
      select: {
        id: true,
        package_template: { select: { id: true, name: true } },
        source_day_blueprint_id: true,
        source_day_blueprint_version_id: true,
        source_day_blueprint: { select: { id: true, display_name: true } },
        source_day_blueprint_version: {
          select: { id: true, version_number: true },
        },
      },
    });
    if (!pkg) throw new NotFoundException('Service Package not found');

    const inquiriesRaw = await this.prisma.inquiries.findMany({
      where: {
        archived_at: null,
        contact: { brand_id: brandId },
        OR: [{ selected_package_id: id }, { source_package_id: id }],
      },
      select: {
        id: true,
        selected_package_id: true,
        source_package_id: true,
        contact: { select: { first_name: true, last_name: true } },
      },
      orderBy: { id: 'asc' },
    });

    const inquiries = inquiriesRaw.map((row) => {
      const roles: ('selected_package' | 'source_package')[] = [];
      if (row.selected_package_id === id) roles.push('selected_package');
      if (row.source_package_id === id) roles.push('source_package');
      const label =
        [row.contact.first_name, row.contact.last_name].filter(Boolean).join(' ').trim() ||
        `Inquiry #${row.id}`;
      return { id: row.id, label, roles };
    });

    const projectsRaw = await this.prisma.projects.findMany({
      where: {
        brand_id: brandId,
        archived_at: null,
        source_package_id: id,
      },
      select: {
        id: true,
        project_name: true,
        wedding_date: true,
      },
      orderBy: { id: 'asc' },
    });

    const projects = projectsRaw.map((p) => ({
      id: p.id,
      name: p.project_name,
      wedding_date: p.wedding_date.toISOString().slice(0, 10),
    }));

    const bp = pkg.source_day_blueprint;
    const bv = pkg.source_day_blueprint_version;
    const versionId = pkg.source_day_blueprint_version_id;
    const source_blueprint =
      bp && versionId != null
        ? {
            blueprint_id: bp.id,
            display_name: bp.display_name,
            version_id: versionId,
            version_number:
              bv && bv.id === versionId ? bv.version_number : null,
          }
        : null;

    return {
      package_template: pkg.package_template,
      source_blueprint,
      inquiries,
      projects,
    };
  }

  async update(id: number, brandId: number, updateDto: UpdatePackageDto) {
    const existing = await this.findOne(id, brandId);
    const becomingActive = updateDto.is_active === true && existing.is_active === false;
    const offerOrder = becomingActive
      ? await this.nextOfferOrder(brandId)
      : undefined;

    await this.prisma.service_packages.update({
      where: { id },
      data: {
         ...updateDto,
         contents: updateDto.contents || undefined,
         ...(offerOrder !== undefined ? { offer_order: offerOrder } : {}),
      },
    });

    // Keep sold film items aligned with PackageFilm junctions (PF-24/25).
    try {
      await ensurePackageFilmsFromContents(this.prisma, id, { strict: true });
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Failed to ensure package films',
      );
    }

    return this.findOne(id, brandId);
  }

  /** Explicit repair for catalogue packages with JSON film items but no junctions. */
  async ensureFilms(id: number, brandId: number) {
    await this.findOne(id, brandId);
    try {
      const result = await ensurePackageFilmsFromContents(this.prisma, id, { strict: true });
      const pkg = await this.findOne(id, brandId);
      return { package: pkg, ...result };
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Failed to ensure package films',
      );
    }
  }

  /** Place a newly activated package after the current offer. */
  private async nextOfferOrder(brandId: number): Promise<number> {
    const highest = await this.prisma.service_packages.aggregate({
      where: { brand_id: brandId, is_active: true },
      _max: { offer_order: true },
    });
    return (highest._max.offer_order ?? -1) + 1;
  }

  async remove(id: number, brandId: number) {
     // Ensure exists
    await this.findOne(id, brandId);

    return this.prisma.service_packages.update({
      where: { id },
      data: { is_active: false },
    });
  }

  async reorder(brandId: number, orderedIds: number[]) {
    await this.prisma.$transaction(
      orderedIds.map((id, index) =>
        this.prisma.service_packages.updateMany({
          where: { id, brand_id: brandId },
          data: { offer_order: index },
        }),
      ),
    );
    return { ok: true };
  }

  async duplicate(id: number, brandId: number) {
    const source = await this.prisma.service_packages.findFirst({
      where: { id, brand_id: brandId },
      include: {
        package_event_days: { orderBy: { order_index: 'asc' } },
        package_films: {
          orderBy: { order_index: 'asc' },
          include: { scene_schedules: { orderBy: { order_index: 'asc' } } },
        },
        package_activities: { orderBy: { order_index: 'asc' } },
        package_crew_slots: {
          include: { equipment: true, activity_assignments: true },
          orderBy: { order_index: 'asc' },
        },
        package_task_overrides: { orderBy: { order_index: 'asc' } },
        package_deliverables: { orderBy: { order_index: 'asc' } },
      },
    });
    if (!source) throw new NotFoundException('Package not found');

    const duplicated = await this.prisma.$transaction(async (tx) => {
      const created = await tx.service_packages.create({
        data: {
          brand_id: brandId,
          name: `Copy of ${source.name}`,
          description: source.description,
          event_category: source.event_category,
          currency: source.currency,
          is_active: false,
          planning_status: PlanningStatus.CREATED,
          workflow_template_id: source.workflow_template_id,
          contents: (source.contents ?? {}) as Prisma.InputJsonValue,
          source_day_blueprint_id: source.source_day_blueprint_id,
          source_day_blueprint_version_id: source.source_day_blueprint_version_id,
          created_from_package_template_id: source.created_from_package_template_id,
          deliverables_seeded: true,
          offer_order: 0,
        },
      });

      const dayMap = new Map<number, number>();
      for (const day of source.package_event_days) {
        const copy = await tx.packageEventDay.create({
          data: {
            package_id: created.id,
            event_day_template_id: day.event_day_template_id,
            order_index: day.order_index,
          },
        });
        dayMap.set(day.id, copy.id);
      }

      const filmMap = new Map<number, number>();
      for (const film of source.package_films) {
        const copy = await tx.packageFilm.create({
          data: {
            package_id: created.id,
            film_id: film.film_id,
            order_index: film.order_index,
            notes: film.notes,
          },
        });
        filmMap.set(film.id, copy.id);
      }

      const slotMap = new Map<number, number>();
      for (const slot of source.package_crew_slots) {
        const dayId = dayMap.get(slot.package_event_day_id);
        if (!dayId) continue;
        const copy = await tx.packageCrewSlot.create({
          data: {
            package_id: created.id,
            package_event_day_id: dayId,
            crew_id: slot.crew_id,
            job_role_id: slot.job_role_id,
            hours: slot.hours,
            label: slot.label,
            order_index: slot.order_index,
          },
        });
        slotMap.set(slot.id, copy.id);
        if (slot.equipment.length > 0) {
          await tx.packageCrewSlotEquipment.createMany({
            data: slot.equipment.map((eq) => ({
              package_crew_slot_id: copy.id,
              equipment_id: eq.equipment_id,
              is_primary: eq.is_primary,
            })),
          });
        }
      }

      const activityMap = new Map<number, number>();
      for (const activity of source.package_activities) {
        const dayId = dayMap.get(activity.package_event_day_id);
        if (!dayId) continue;
        const copy = await tx.packageActivity.create({
          data: {
            package_id: created.id,
            package_event_day_id: dayId,
            source_day_blueprint_activity_id: activity.source_day_blueprint_activity_id,
            name: activity.name,
            description: activity.description,
            location_label: activity.location_label,
            color: activity.color,
            icon: activity.icon,
            start_time: activity.start_time,
            end_time: activity.end_time,
            duration_minutes: activity.duration_minutes,
            order_index: activity.order_index,
          },
        });
        activityMap.set(activity.id, copy.id);
      }

      // Copy package film scene schedules after activities so activity FKs can remap.
      for (const film of source.package_films) {
        const newFilmId = filmMap.get(film.id);
        if (!newFilmId) continue;
        for (const schedule of film.scene_schedules) {
          await tx.packageFilmSceneSchedule.create({
            data: {
              package_film_id: newFilmId,
              scene_id: schedule.scene_id,
              event_day_template_id: schedule.event_day_template_id,
              package_activity_id: schedule.package_activity_id
                ? activityMap.get(schedule.package_activity_id) ?? null
                : null,
              scheduled_start_time: schedule.scheduled_start_time,
              scheduled_duration_minutes: schedule.scheduled_duration_minutes,
              moment_schedules: schedule.moment_schedules ?? undefined,
              beat_schedules: schedule.beat_schedules ?? undefined,
              notes: schedule.notes,
              order_index: schedule.order_index,
            },
          });
        }
      }

      const activityLinks = source.package_crew_slots.flatMap((slot) => {
        const slotId = slotMap.get(slot.id);
        if (!slotId) return [];
        return slot.activity_assignments.flatMap((link) => {
          const activityId = activityMap.get(link.package_activity_id);
          if (!activityId) return [];
          return [{ package_crew_slot_id: slotId, package_activity_id: activityId }];
        });
      });
      if (activityLinks.length > 0) {
        await tx.packageCrewSlotActivity.createMany({ data: activityLinks });
      }

      if (source.package_task_overrides.length > 0) {
        await tx.packageTaskOverride.createMany({
          data: source.package_task_overrides.map((row) => ({
            package_id: created.id,
            task_generation_rule_id: row.task_generation_rule_id,
            task_library_id: row.task_library_id,
            action: row.action,
            override_name: row.override_name,
            override_hours: row.override_hours,
            override_assignee_role: row.override_assignee_role,
            phase: row.phase,
            order_index: row.order_index,
            is_active: row.is_active,
          })),
        });
      }

      if (source.package_deliverables.length > 0) {
        await tx.packageDeliverable.createMany({
          data: source.package_deliverables.map((row) => ({
            package_id: created.id,
            name: row.name,
            price: row.price,
            order_index: row.order_index,
            package_film_id: row.package_film_id ? filmMap.get(row.package_film_id) ?? null : null,
          })),
        });
      }

      const remappedContents = remapPackageFilmContents(
        source.contents as Prisma.JsonValue,
        filmMap,
      );
      await tx.service_packages.update({
        where: { id: created.id },
        data: { contents: remappedContents as Prisma.InputJsonValue },
      });

      return created;
    });

    // Repair any film items that existed in JSON without junctions on the source.
    try {
      await ensurePackageFilmsFromContents(this.prisma, duplicated.id, { strict: false });
    } catch {
      // Duplicate already has remapped junctions; non-strict ensure is best-effort.
    }

    return this.findOne(duplicated.id, brandId);
  }

  async listDeliverables(id: number, brandId: number) {
    await this.findOne(id, brandId);
    return ensurePackageDeliverables(this.prisma, id);
  }

  async createDeliverable(id: number, brandId: number, input: { name: string; price?: number }) {
    await this.findOne(id, brandId);
    await ensurePackageDeliverables(this.prisma, id);
    const last = await this.prisma.packageDeliverable.findFirst({
      where: { package_id: id },
      orderBy: { order_index: 'desc' },
      select: { order_index: true },
    });
    const created = await this.prisma.packageDeliverable.create({
      data: {
        package_id: id,
        name: input.name.trim(),
        price: input.price ?? 0,
        order_index: (last?.order_index ?? -1) + 1,
      },
    });
    return toDeliverableRow(created);
  }

  async updateDeliverable(
    id: number,
    deliverableId: number,
    brandId: number,
    input: { name?: string; price?: number; order_index?: number },
  ) {
    await this.findOne(id, brandId);
    const existing = await this.prisma.packageDeliverable.findFirst({
      where: { id: deliverableId, package_id: id },
    });
    if (!existing) throw new NotFoundException('Deliverable not found');
    const updated = await this.prisma.packageDeliverable.update({
      where: { id: deliverableId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.price !== undefined ? { price: input.price } : {}),
        ...(input.order_index !== undefined ? { order_index: input.order_index } : {}),
      },
    });
    return toDeliverableRow(updated);
  }

  async removeDeliverable(id: number, deliverableId: number, brandId: number) {
    await this.findOne(id, brandId);
    const existing = await this.prisma.packageDeliverable.findFirst({
      where: { id: deliverableId, package_id: id },
    });
    if (!existing) throw new NotFoundException('Deliverable not found');
    await this.prisma.packageDeliverable.delete({ where: { id: deliverableId } });
    return { ok: true };
  }
}

function emptyPrice() {
  return {
    _totalCrewCost: 0,
    _totalEquipmentCost: 0,
    _taskCost: 0,
    _deliverablesCost: 0,
    _totalCost: 0,
    _tax: null,
  };
}
