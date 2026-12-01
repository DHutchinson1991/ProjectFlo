import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { linkClonedFilmUsages } from '../../content/coverage/link-cloned-usages';
import { Prisma, InquiryWizardStage } from '@prisma/client';
import { DEFAULT_CURRENCY } from '@projectflo/shared';
import { ProjectFilmCloneService } from './project-film-clone.service';
import { buildPackageContentsSnapshot } from './package-contents-snapshot.util';
import { addMinutesToClock, resolveInstanceDayDate } from './event-day-date';
import { readDayWideVenueFromSubmissions } from '../clients/couple-name';
import { confirmedGuestCount, confirmedGuestCountFromResponses } from '../inquiries/guest-count';
import { slotTextFromWizard } from '../inquiries/wizard-response-facts';
import { applyVenueToDay } from './apply-venue-to-day';
import { ensurePackageFilmsFromContents } from '../../catalog/packages/services/ensure-package-films';

/**
 * Owner target for cloning — exactly one of projectId or inquiryId must be set.
 */
export interface CloneTarget {
  projectId?: number;
  inquiryId?: number;
  packageId: number;
}

/** Options that influence how subjects are cloned. */
export interface CloneOptions {
  /** Override guest count for group subjects with role_name "Guests". */
  guestCount?: number;
  /** Wedding / event date. The wedding day lands here; other days offset from it. */
  eventDate?: Date | null;
  venueName?: string | null;
  venueAddress?: string | null;
}

/**
 * Parse a guest-count range string (e.g. "50 – 150") into its midpoint.
 * Returns null if the string is empty / unparseable.
 */
export function parseGuestCountMidpoint(range: string | null | undefined): number | null {
  if (!range) return null;
  const trimmed = range.trim();

  // "Under 50" → 50
  const underMatch = trimmed.match(/^under\s+(\d+)/i);
  if (underMatch) return parseInt(underMatch[1], 10);

  // "300+" → 300
  const plusMatch = trimmed.match(/^(\d+)\+$/i);
  if (plusMatch) return parseInt(plusMatch[1], 10);

  // "50 – 150" or "50-150" or "50 - 150" → midpoint
  const rangeMatch = trimmed.match(/(\d+)\s*[–\-]\s*(\d+)/);
  if (rangeMatch) {
    const lo = parseInt(rangeMatch[1], 10);
    const hi = parseInt(rangeMatch[2], 10);
    return Math.round((lo + hi) / 2);
  }

  // Plain number
  const plainNum = parseInt(trimmed, 10);
  return isNaN(plainNum) ? null : plainNum;
}

/**
 * ProjectPackageCloneService
 *
 * Clones an entire service_packages record (and all its sub-entities) into
 * independent snapshot tables owned by either a project or an inquiry.
 * After cloning, the data is fully decoupled from the package — edits
 * to either side never propagate.
 *
 * Dual-owner support: each row gets either project_id OR inquiry_id set (never both).
 *
 * Entity copy order (respecting FK dependencies):
 *   1. PackageEventDay            → ProjectEventDay
 *   2. PackageActivity            → ProjectActivity
 *   3. PackageActivityMoment      → ProjectActivityMoment
 *   4. PackageEventDaySubject     → ProjectEventDaySubject
 *   5. PackageLocationSlot        → ProjectLocationSlot
 *   6. PackageCrewSlot         → ProjectCrewSlot
 *   7. PackageCrewSlotEquipment → ProjectCrewSlotEquipment
 *   8. PackageFilm                → ProjectFilm
 *   9. PackageFilmSceneSchedule   → ProjectFilmSceneSchedule
 *  10. PackageCrewSlotActivity  → ProjectCrewSlotActivity
 *  11. SubjectActivityAssignment   → ProjectSubjectActivityAssignment
 *  12. LocationActivityAssignment  → ProjectLocationActivityAssignment
 */
@Injectable()
export class ProjectPackageCloneService {
  private readonly logger = new Logger(ProjectPackageCloneService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly filmCloneService: ProjectFilmCloneService,
  ) {}

  /**
   * Clone all package entities into snapshot tables owned by a project.
   * Backward-compatible convenience wrapper.
   */
  async clonePackageToProject(
    projectId: number,
    packageId: number,
    tx?: Prisma.TransactionClient,
    options?: CloneOptions,
  ) {
    return this.clonePackageToOwner({ projectId, packageId }, tx, options);
  }

  /**
   * Clone all package entities into snapshot tables owned by an inquiry.
   */
  async clonePackageToInquiry(
    inquiryId: number,
    packageId: number,
    tx?: Prisma.TransactionClient,
    options?: CloneOptions,
  ) {
    return this.clonePackageToOwner({ inquiryId, packageId }, tx, options);
  }

  /**
   * Generic clone: accepts a CloneTarget specifying either projectId or inquiryId.
   * Safe to call within an existing transaction (pass `tx`) or standalone.
   */
  async clonePackageToOwner(
    target: CloneTarget,
    tx?: Prisma.TransactionClient,
    options?: CloneOptions,
  ) {
    if (!target.projectId && !target.inquiryId) {
      throw new BadRequestException('CloneTarget must specify either projectId or inquiryId');
    }
    if (target.projectId && target.inquiryId) {
      throw new BadRequestException('CloneTarget cannot specify both projectId and inquiryId');
    }
    const prisma = tx ?? this.prisma;
    return this._clone(prisma, target, options);
  }

  // ──────────────────────────────────────────────────────────────────

  /**
   * Build the owner fields object to spread into every create() call.
   */
  private _ownerFields(target: CloneTarget) {
    return target.projectId
      ? { project_id: target.projectId }
      : { inquiry_id: target.inquiryId };
  }

  private async _clone(
    prisma: Prisma.TransactionClient | PrismaService,
    target: CloneTarget,
    options?: CloneOptions,
  ) {
    const ownerLabel = target.projectId
      ? `project ${target.projectId}`
      : `inquiry ${target.inquiryId}`;
    const packageId = target.packageId;
    const ownerFields = this._ownerFields(target);

    this.logger.log(`Cloning package ${packageId} → ${ownerLabel}`);

    // ── 0. Verify package exists ──────────────────────────────────
    const pkg = await prisma.service_packages.findUnique({
      where: { id: packageId },
      select: { id: true, contents: true, brand_id: true },
    });
    if (!pkg) throw new NotFoundException(`Package ${packageId} not found`);

    // ── 1. Clone PackageEventDay → ProjectEventDay ────────────────
    const packageEventDays = await prisma.packageEventDay.findMany({
      where: { package_id: packageId },
      orderBy: { order_index: 'asc' },
      include: {
        event_day: {
          include: {
            activity_presets: {
              where: { is_active: true },
              orderBy: { order_index: 'asc' },
              include: { moments: { orderBy: { order_index: 'asc' } } },
            },
          },
        },
      },
    });

    for (const ped of packageEventDays) {
      await this.ensurePackageDayPresets(prisma, ped);
    }

    const dayRefs = packageEventDays.map((ped) => ({
      name: ped.event_day?.name ?? `Day ${ped.order_index + 1}`,
      orderIndex: ped.order_index,
    }));

    // Map: PackageEventDay.id → ProjectEventDay.id
    const eventDayMap = new Map<number, number>();
    // Also: EventDay.id → ProjectEventDay.id (for crew slots/subjects that reference template IDs)
    const templateToProjectDayMap = new Map<number, number>();
    let primaryDayId: number | null = null;

    for (const ped of packageEventDays) {
      const name = ped.event_day?.name ?? `Day ${ped.order_index + 1}`;
      const projectEventDay = await prisma.projectEventDay.create({
        data: {
          ...ownerFields,
          event_day_template_id: ped.event_day_template_id,
          name,
          date: resolveInstanceDayDate({
            dayName: name,
            orderIndex: ped.order_index,
            days: dayRefs,
            eventDate: options?.eventDate ?? null,
          }),
          order_index: ped.order_index,
        },
      });
      eventDayMap.set(ped.id, projectEventDay.id);
      templateToProjectDayMap.set(ped.event_day_template_id, projectEventDay.id);
      if (/wedding/i.test(name) || primaryDayId == null) primaryDayId = projectEventDay.id;
    }

    this.logger.debug(`  Event days cloned: ${eventDayMap.size}`);

    // ── 1b. Clone schedule sections, then retarget activities ─────
    const packageSections = await prisma.packageScheduleSection.findMany({
      where: { package_event_day: { package_id: packageId } },
      orderBy: [{ package_event_day_id: 'asc' }, { order_index: 'asc' }, { id: 'asc' }],
    });
    const sectionMap = new Map<number, number>();
    for (const section of packageSections) {
      const projDayId = eventDayMap.get(section.package_event_day_id);
      if (!projDayId) continue;
      const projectSection = await prisma.projectScheduleSection.create({
        data: {
          project_event_day_id: projDayId,
          source_package_section_id: section.id,
          name: section.name,
          color: section.color,
          order_index: section.order_index,
        },
      });
      sectionMap.set(section.id, projectSection.id);
    }
    this.logger.debug(`  Sections cloned: ${sectionMap.size}`);

    // ── 2. Clone PackageActivity → ProjectActivity ────────────────
    const packageActivities = await prisma.packageActivity.findMany({
      where: { package_id: packageId },
      orderBy: [{ package_event_day_id: 'asc' }, { order_index: 'asc' }, { id: 'asc' }],
    });

    // Map: PackageActivity.id → ProjectActivity.id
    const activityMap = new Map<number, number>();

    for (const pa of packageActivities) {
      const projDayId = eventDayMap.get(pa.package_event_day_id);
      if (!projDayId) continue; // Orphan — skip

      const projectActivity = await prisma.projectActivity.create({
        data: {
          ...ownerFields,
          project_event_day_id: projDayId,
          package_activity_id: pa.id, // Traceability link
          name: pa.name,
          description: pa.description,
          location_label: pa.location_label,
          color: pa.color,
          icon: pa.icon,
          start_time: pa.start_time,
          end_time: pa.end_time,
          duration_minutes: pa.duration_minutes,
          order_index: pa.order_index,
          section_id: pa.section_id ? sectionMap.get(pa.section_id) ?? null : null,
          is_locked: false,
          coverage_slots: pa.coverage_slots,
        },
      });
      activityMap.set(pa.id, projectActivity.id);
    }

    this.logger.debug(`  Activities cloned: ${activityMap.size}`);

    // ── 3. Clone PackageActivityMoment → ProjectActivityMoment ────
    const packageMoments = await prisma.packageActivityMoment.findMany({
      where: { package_activity: { package_id: packageId }, removed_at: null },
      orderBy: [{ package_activity_id: 'asc' }, { order_index: 'asc' }],
    });

    let momentsCopied = 0;
    for (const pm of packageMoments) {
      const projActivityId = activityMap.get(pm.package_activity_id);
      if (!projActivityId) continue;

      await prisma.projectActivityMoment.create({
        data: {
          ...ownerFields,
          project_activity_id: projActivityId,
          source_package_moment_id: pm.id,
          name: pm.name,
          description: pm.description,
          order_index: pm.order_index,
          duration_seconds: pm.duration_seconds,
          is_required: pm.is_required,
          notes: pm.notes,
          coverage_mode: pm.coverage_mode,
          custom_coverage_slots: pm.custom_coverage_slots,
        },
      });
      momentsCopied++;
    }

    this.logger.debug(`  Activity moments cloned: ${momentsCopied}`);

    // ── 4. Clone PackageEventDaySubject → ProjectEventDaySubject ──
    const packageSubjects = await prisma.packageDaySubject.findMany({
      where: { package_id: packageId },
      orderBy: [{ event_day_template_id: 'asc' }, { order_index: 'asc' }],
      include: { role_template: { select: { is_group: true, role_name: true } } },
    });

    // Map: PackageEventDaySubject.id → ProjectEventDaySubject.id
    const subjectMap = new Map<number, number>();

    for (const ps of packageSubjects) {
      const projDayId = templateToProjectDayMap.get(ps.event_day_template_id);
      if (!projDayId) continue;

      // Determine count: override Guests with guestCount from inquiry if provided
      let subjectCount = ps.count ?? null;
      const isGuestsRole = ps.role_template?.role_name?.toLowerCase() === 'guests'
        || ps.name.toLowerCase() === 'guests';
      if (isGuestsRole && options?.guestCount) {
        subjectCount = options.guestCount;
      }

      // Initialize member_names for named groups (Bridesmaids, Groomsmen, etc.)
      // Guests are anonymous — no member_names
      const isNamedGroup = ps.role_template?.is_group && !isGuestsRole && subjectCount;
      const memberNames = isNamedGroup
        ? Array<string>(subjectCount as number).fill('')
        : undefined;

      const projectSubject = await prisma.projectDaySubject.create({
        data: {
          ...ownerFields,
          project_event_day_id: projDayId,
          source_package_subject_id: ps.id,
          role_template_id: ps.role_template_id,
          name: ps.name,
          real_name: null, // User fills this in later
          count: subjectCount,
          member_names: memberNames ?? undefined,
          notes: ps.notes,
          order_index: ps.order_index,
        },
      });
      subjectMap.set(ps.id, projectSubject.id);
    }

    this.logger.debug(`  Subjects cloned: ${subjectMap.size}`);

    // ── 5. Clone PackageLocationSlot → ProjectLocationSlot ────────
    const packageLocationSlots = await prisma.packageLocationSlot.findMany({
      where: { package_id: packageId },
      orderBy: [{ event_day_template_id: 'asc' }, { location_number: 'asc' }],
    });

    // Map: PackageLocationSlot.id → ProjectLocationSlot.id
    const locationSlotMap = new Map<number, number>();

    for (const pls of packageLocationSlots) {
      const projDayId = templateToProjectDayMap.get(pls.event_day_template_id);
      if (!projDayId) continue;

      const projectLocationSlot = await prisma.projectLocationSlot.create({
        data: {
          ...ownerFields,
          project_event_day_id: projDayId,
          source_package_location_slot_id: pls.id,
          location_number: pls.location_number,
          name: null, // User fills this in later
          address: null,
          location_id: null, // User binds real venue later
          order_index: pls.location_number, // Use slot number as order
        },
      });
      locationSlotMap.set(pls.id, projectLocationSlot.id);
    }

    if (options?.venueName && primaryDayId) {
      await applyVenueToDay(prisma, primaryDayId, options.venueName, options.venueAddress ?? null, ownerFields);
    }

    this.logger.debug(`  Location slots cloned: ${locationSlotMap.size}`);

    // ── 5b. Clone PackageSpaceSlot → ProjectSpaceSlot ────────
    const packageSpaceSlots = await prisma.packageSpaceSlot.findMany({
      where: { package_id: packageId },
      include: {
        type_tags: true,
        objects: { orderBy: { order_index: 'asc' } },
        subject_positions: { orderBy: { order_index: 'asc' } },
        camera_positions: { orderBy: { order_index: 'asc' } },
      },
      orderBy: [{ event_day_template_id: 'asc' }, { label: 'asc' }],
    });

    const spaceSlotMap = new Map<number, number>();
    const packageObjectToProjectObject = new Map<number, number>();
    const pendingSpaceSlotCameras: Array<{
      projectSpaceSlotId: number;
      camera: (typeof packageSpaceSlots)[number]['camera_positions'][number];
    }> = [];

    for (const pss of packageSpaceSlots) {
      const projDayId = templateToProjectDayMap.get(pss.event_day_template_id);
      if (!projDayId) continue;

      const projLocationSlotId = pss.location_slot_id
        ? locationSlotMap.get(pss.location_slot_id) ?? null
        : null;

      const projectSpaceSlot = await prisma.projectSpaceSlot.create({
        data: {
          ...ownerFields,
          project_event_day_id: projDayId,
          source_package_space_slot_id: pss.id,
          label: pss.label,
          project_location_slot_id: projLocationSlotId,
          location_space_id: pss.location_space_id,
          canvas_width: pss.canvas_width,
          canvas_height: pss.canvas_height,
          layout_json: pss.layout_json ?? undefined,
          ...(pss.type_tags.length ? {
            type_tags: { create: pss.type_tags.map((t) => ({ space_type: t.space_type })) },
          } : {}),
        },
      });
      spaceSlotMap.set(pss.id, projectSpaceSlot.id);

      for (const object of pss.objects) {
        const projectObject = await prisma.projectSpaceSlotObject.create({
          data: {
            project_space_slot_id: projectSpaceSlot.id,
            object_type: object.object_type,
            label: object.label,
            x: object.x,
            y: object.y,
            width: object.width,
            height: object.height,
            rotation: object.rotation,
            metadata: object.metadata ?? undefined,
            order_index: object.order_index,
          },
        });
        packageObjectToProjectObject.set(object.id, projectObject.id);
      }

      for (const subjectPosition of pss.subject_positions) {
        const projectDaySubjectId = subjectPosition.day_subject_id
          ? subjectMap.get(subjectPosition.day_subject_id) ?? null
          : null;
        const boundObjectId = subjectPosition.bound_object_id
          ? packageObjectToProjectObject.get(subjectPosition.bound_object_id) ?? null
          : null;

        await prisma.projectSpaceSlotSubject.create({
          data: {
            project_space_slot_id: projectSpaceSlot.id,
            project_day_subject_id: projectDaySubjectId,
            label: subjectPosition.label,
            x: subjectPosition.x,
            y: subjectPosition.y,
            order_index: subjectPosition.order_index,
          },
        });
      }

      for (const camera of pss.camera_positions) {
        pendingSpaceSlotCameras.push({
          projectSpaceSlotId: projectSpaceSlot.id,
          camera,
        });
      }
    }

    this.logger.debug(`  Space slots cloned: ${spaceSlotMap.size}`);

    // ── 6. Clone PackageCrewSlot → ProjectCrewSlot ──────────
    const packageCrewSlots = await prisma.packageCrewSlot.findMany({
      where: { package_id: packageId },
      include: {
        package_event_day: { select: { event_day_template_id: true } },
        equipment: true, // PackageCrewSlotEquipment[]
      },
      orderBy: [{ package_event_day_id: 'asc' }, { order_index: 'asc' }],
    });

    // Map: PackageCrewSlot.id → ProjectCrewSlot.id
    const crewSlotMap = new Map<number, number>();

    for (const po of packageCrewSlots) {
      const projDayId = templateToProjectDayMap.get(po.package_event_day.event_day_template_id);
      if (!projDayId) continue;

      const projectCrewSlot = await prisma.projectCrewSlot.create({
        data: {
          ...ownerFields,
          project_event_day_id: projDayId,
          source_slot_id: po.id,
          crew_id: po.crew_id, // Carry over crew assignment
          job_role_id: po.job_role_id,
          hours: po.hours,
          label: po.label,
          order_index: po.order_index,
        },
      });
      crewSlotMap.set(po.id, projectCrewSlot.id);

      // ── 7. Clone PackageCrewSlotEquipment → ProjectCrewSlotEquipment
      for (const eq of po.equipment) {
        await prisma.projectCrewSlotEquipment.create({
          data: {
            project_crew_slot_id: projectCrewSlot.id,
            equipment_id: eq.equipment_id,
            is_primary: eq.is_primary,
          },
        });
      }
    }

    this.logger.debug(`  Crew slots cloned: ${crewSlotMap.size}`);

    for (const { projectSpaceSlotId, camera } of pendingSpaceSlotCameras) {
      const projectCrewSlotId = camera.crew_slot_id
        ? crewSlotMap.get(camera.crew_slot_id) ?? null
        : null;

      await prisma.projectSpaceSlotCamera.create({
        data: {
          project_space_slot_id: projectSpaceSlotId,
          project_crew_slot_id: projectCrewSlotId,
          label: camera.label,
          x: camera.x,
          y: camera.y,
          rotation: camera.rotation,
          focal_length_mm: camera.focal_length_mm,
          is_unmanned: camera.is_unmanned,
          order_index: camera.order_index,
        },
      });
    }

    // ── 8. Clone PackageFilm → ProjectFilm ────────────────────────
    // Repair JSON-only film items before filtering, so sold films are not dropped.
    await ensurePackageFilmsFromContents(prisma, packageId, { strict: false });
    const ensuredPkg = await prisma.service_packages.findUnique({
      where: { id: packageId },
      select: { contents: true },
    });

    // Only clone the PackageFilm records that are currently listed in
    // contents.items, so orphaned records (from previously removed films)
    // are not carried over.
    const contentsItems: Array<{ type: string; config?: { package_film_id?: number } }> =
      (ensuredPkg?.contents as Prisma.JsonObject | null)?.items as typeof contentsItems
      ?? (pkg.contents as Prisma.JsonObject | null)?.items as typeof contentsItems
      ?? [];
    const contentsFilmIds = contentsItems
      .filter(item => item.type === 'film' && item.config?.package_film_id)
      .map(item => item.config!.package_film_id as number);
    const packageFilmWhere = contentsFilmIds.length > 0
      ? { package_id: packageId, id: { in: contentsFilmIds } }
      : { package_id: packageId };

    const packageFilms = await prisma.packageFilm.findMany({
      where: packageFilmWhere,
      include: {
        film: {
          include: {
            scenes: {
              orderBy: { order_index: 'asc' },
              include: {
                schedule: { include: { event_day: true } },
              },
            },
          },
        },
        scene_schedules: {
          include: { event_day: true },
          orderBy: { order_index: 'asc' },
        },
      },
      orderBy: { order_index: 'asc' },
    });

    // Map: PackageFilm.id → ProjectFilm.id
    const filmMap = new Map<number, number>();

    for (const pf of packageFilms) {
      const existingProjectFilm = target.projectId
        ? await prisma.projectFilm.findUnique({
            where: {
              project_id_film_id: { project_id: target.projectId, film_id: pf.film_id },
            },
          })
        : await prisma.projectFilm.findUnique({
            where: {
              inquiry_id_film_id: { inquiry_id: target.inquiryId!, film_id: pf.film_id },
            },
          });

      const projectFilm =
        existingProjectFilm ??
        (await prisma.projectFilm.create({
          data: {
            ...ownerFields,
            film_id: pf.film_id,
            package_film_id: pf.id, // Traceability link
            order_index: pf.order_index,
          },
        }));

      if (existingProjectFilm && existingProjectFilm.package_film_id !== pf.id) {
        await prisma.projectFilm.update({
          where: { id: existingProjectFilm.id },
          data: { package_film_id: pf.id, order_index: pf.order_index },
        });
      }

      filmMap.set(pf.id, projectFilm.id);

      // ── 9. Clone scene schedules (package override > film default)
      if (pf.film?.scenes) {
        for (const scene of pf.film.scenes) {
          const pkgSchedule = pf.scene_schedules.find(
            (s) => s.scene_id === scene.id,
          );
          const filmSchedule = scene.schedule;
          const source = pkgSchedule || filmSchedule;

          if (source) {
            const eventDayId = source.event_day_template_id;
            const projectEventDayId = eventDayId
              ? templateToProjectDayMap.get(eventDayId) ?? null
              : null;

            // Resolve project activity from the package_activity_id on the schedule
            let projectActivityId: number | null = null;
            if (pkgSchedule?.package_activity_id) {
              projectActivityId =
                activityMap.get(pkgSchedule.package_activity_id) ?? null;
            }

            await prisma.projectFilmSceneSchedule.upsert({
              where: {
                project_film_id_scene_id: {
                  project_film_id: projectFilm.id,
                  scene_id: scene.id,
                },
              },
              create: {
                project_film_id: projectFilm.id,
                scene_id: scene.id,
                project_event_day_id: projectEventDayId,
                project_activity_id: projectActivityId,
                scheduled_start_time: source.scheduled_start_time,
                scheduled_duration_minutes: source.scheduled_duration_minutes,
                moment_schedules:
                  source.moment_schedules ?? Prisma.JsonNull,
                beat_schedules:
                  source.beat_schedules ?? Prisma.JsonNull,
                notes: source.notes,
                order_index: scene.order_index,
                is_locked: false,
              },
              update: {
                project_event_day_id: projectEventDayId,
                project_activity_id: projectActivityId,
                scheduled_start_time: source.scheduled_start_time,
                scheduled_duration_minutes: source.scheduled_duration_minutes,
                moment_schedules:
                  source.moment_schedules ?? Prisma.JsonNull,
                beat_schedules:
                  source.beat_schedules ?? Prisma.JsonNull,
                notes: source.notes,
                order_index: scene.order_index,
              },
            });
          }
        }
      }
    }

    this.logger.debug(`  Films cloned: ${filmMap.size}`);

    // ── 9b. Deep-clone film content (tracks, scenes, moments, beats, etc.) ──
    for (const pf of packageFilms) {
      const projectFilmId = filmMap.get(pf.id);
      if (projectFilmId && pf.film_id) {
        await this.filmCloneService.cloneFilmContent(
          {
            projectId: target.projectId,
            inquiryId: target.inquiryId,
            projectFilmId,
          },
          pf.film_id,
          prisma as Prisma.TransactionClient,
        );
      }
    }

    await linkClonedFilmUsages(prisma, {
      projectId: target.projectId,
      inquiryId: target.inquiryId,
    });

    // ── 10. Clone PackageCrewSlotActivity → ProjectCrewSlotActivity
    const opAssignments = await prisma.packageCrewSlotActivity.findMany({
      where: {
        package_crew_slot: { package_id: packageId },
      },
    });

    let opAssignmentsCopied = 0;
    for (const oa of opAssignments) {
      const projCrewSlotId = crewSlotMap.get(oa.package_crew_slot_id);
      const projActivityId = activityMap.get(oa.package_activity_id);
      if (!projCrewSlotId || !projActivityId) continue;

      await prisma.projectCrewSlotActivity.create({
        data: {
          project_crew_slot_id: projCrewSlotId,
          project_activity_id: projActivityId,
        },
      });
      opAssignmentsCopied++;
    }

    this.logger.debug(`  Crew slot assignments cloned: ${opAssignmentsCopied}`);

    // ── 11. Clone SubjectActivityAssignment → ProjectSubjectActivityAssignment
    const subAssignments = await prisma.packageDaySubjectActivity.findMany({
      where: {
        package_day_subject: { package_id: packageId },
      },
    });

    let subAssignmentsCopied = 0;
    for (const sa of subAssignments) {
      const projSubjectId = subjectMap.get(sa.package_day_subject_id);
      const projActivityId = activityMap.get(sa.package_activity_id);
      if (!projSubjectId || !projActivityId) continue;

      await prisma.projectDaySubjectActivity.create({
        data: {
          project_day_subject_id: projSubjectId,
          project_activity_id: projActivityId,
        },
      });
      subAssignmentsCopied++;
    }

    this.logger.debug(`  Subject assignments cloned: ${subAssignmentsCopied}`);

    // ── 12. Clone LocationActivityAssignment → ProjectLocationActivityAssignment
    const locAssignments = await prisma.locationActivityAssignment.findMany({
      where: {
        package_location_slot: { package_id: packageId },
      },
    });

    let locAssignmentsCopied = 0;
    for (const la of locAssignments) {
      const projLocationSlotId = locationSlotMap.get(
        la.package_location_slot_id,
      );
      const projActivityId = activityMap.get(la.package_activity_id);
      if (!projLocationSlotId || !projActivityId) continue;

      await prisma.projectLocationActivityAssignment.create({
        data: {
          project_location_slot_id: projLocationSlotId,
          project_activity_id: projActivityId,
        },
      });
      locAssignmentsCopied++;
    }

    this.logger.debug(`  Location assignments cloned: ${locAssignmentsCopied}`);

    // ── 12b. Clone SpaceActivityAssignment → ProjectSpaceActivityAssignment
    const spaceAssignments = await prisma.spaceActivityAssignment.findMany({
      where: {
        package_space_slot: { package_id: packageId },
      },
    });

    let spaceAssignmentsCopied = 0;
    for (const sa of spaceAssignments) {
      const projSpaceSlotId = spaceSlotMap.get(sa.package_space_slot_id);
      const projActivityId = activityMap.get(sa.package_activity_id);
      if (!projSpaceSlotId || !projActivityId) continue;

      await prisma.projectSpaceActivityAssignment.create({
        data: {
          project_space_slot_id: projSpaceSlotId,
          project_activity_id: projActivityId,
        },
      });
      spaceAssignmentsCopied++;
    }

    this.logger.debug(`  Space assignments cloned: ${spaceAssignmentsCopied}`);

    // ── Summary ───────────────────────────────────────────────────
    const summary = {
      owner_id: target.projectId ?? target.inquiryId,
      owner_type: target.projectId ? 'project' : 'inquiry',
      source_package_id: packageId,
      event_days_created: eventDayMap.size,
      activities_created: activityMap.size,
      moments_created: momentsCopied,
      subjects_created: subjectMap.size,
      location_slots_created: locationSlotMap.size,
      space_slots_created: spaceSlotMap.size,
      crew_slots_created: crewSlotMap.size,
      films_created: filmMap.size,
      crew_slot_assignments_created: opAssignmentsCopied,
      subject_assignments_created: subAssignmentsCopied,
      location_assignments_created: locAssignmentsCopied,
    };

    this.logger.log(
      `Package ${packageId} → ${ownerLabel} clone complete: ` +
        JSON.stringify(summary),
    );

    // ── Post-clone: prefill locations & subjects from Inquiry Wizard responses ─
    if (target.inquiryId) {
      try {
        await this._prefillFromInquiryWizard(prisma, target.inquiryId, pkg.brand_id);
      } catch (err) {
        this.logger.warn(
          `Post-clone Inquiry Wizard prefill for inquiry ${target.inquiryId} failed (non-fatal): ${err}`,
        );
      }
    }

    return summary;
  }

  // ──────────────────────────────────────────────────────────────────
  // Sync from Package (delete existing + re-clone)
  // ──────────────────────────────────────────────────────────────────

  /**
   * Delete all instance schedule data for a project, then re-clone from
   * its source_package_id. Runs in a transaction so it's all-or-nothing.
   */
  async syncProjectScheduleFromPackage(projectId: number) {
    const project = await this.prisma.projects.findUnique({
      where: { id: projectId },
      select: { id: true, source_package_id: true, inquiry_id: true, wedding_date: true, guest_count: true },
    });
    if (!project) throw new NotFoundException(`Project ${projectId} not found`);
    if (!project.source_package_id) {
      throw new NotFoundException(`Project ${projectId} has no source package`);
    }
    const context = await this.scheduleContext(project.inquiry_id, project.wedding_date, project.guest_count);

    return this.prisma.$transaction(async (tx) => {
      await this._deleteInstanceData(tx, { project_id: projectId });
      const result = await this._clone(tx, { projectId, packageId: project.source_package_id! }, context);
      await this._reassignProjectTasksFromCrew(tx, projectId);
      return result;
    });
  }

  /**
   * Delete all instance schedule data for an inquiry, then re-clone from
   * its source_package_id.
   */
  async syncInquiryScheduleFromPackage(inquiryId: number) {
    const booked = await this.prisma.projects.findFirst({
      where: { inquiry_id: inquiryId, archived_at: null },
      select: { id: true },
    });
    if (booked) return this.syncProjectScheduleFromPackage(booked.id);

    const inquiry = await this.prisma.inquiries.findUnique({
      where: { id: inquiryId },
      select: { id: true, source_package_id: true, selected_package_id: true, wedding_date: true, guest_count: true },
    });
    if (!inquiry) throw new NotFoundException(`Inquiry ${inquiryId} not found`);
    const packageId = inquiry.source_package_id ?? inquiry.selected_package_id;
    if (!packageId) {
      throw new NotFoundException(`Inquiry ${inquiryId} has no source package`);
    }

    if (!inquiry.source_package_id && inquiry.selected_package_id) {
      const pkg = await this.prisma.service_packages.findUnique({
        where: { id: inquiry.selected_package_id },
        select: {
          id: true,
          name: true,
          currency: true,
          contents: true,
          source_day_blueprint_id: true,
          source_day_blueprint_version_id: true,
          source_day_blueprint: { select: { id: true, key: true, display_name: true } },
          source_day_blueprint_version: { select: { id: true, version_number: true } },
        },
      });

      await this.prisma.inquiries.update({
        where: { id: inquiryId },
        data: {
          source_package_id: inquiry.selected_package_id,
          package_contents_snapshot: buildPackageContentsSnapshot(pkg) ?? Prisma.JsonNull,
        },
      });
    }

    const context = await this.scheduleContext(inquiryId, inquiry.wedding_date, inquiry.guest_count);

    return this.prisma.$transaction(async (tx) => {
      await this._deleteInstanceData(tx, { inquiry_id: inquiryId });
      const result = await this._clone(tx, { inquiryId, packageId }, context);
      await this._reassignInquiryTasksFromCrew(tx, inquiryId);
      return result;
    });
  }

  async contextForInquiry(inquiryId: number): Promise<CloneOptions> {
    const inquiry = await this.prisma.inquiries.findUnique({
      where: { id: inquiryId },
      select: { wedding_date: true, guest_count: true },
    });
    return this.scheduleContext(inquiryId, inquiry?.wedding_date ?? null, inquiry?.guest_count ?? null);
  }

  private async scheduleContext(
    inquiryId: number | null,
    eventDate: Date | null,
    guestCountRaw: string | null,
  ): Promise<CloneOptions> {
    const confirmedFromInquiry = confirmedGuestCount(guestCountRaw) ?? undefined;
    if (!inquiryId) return { eventDate, guestCount: confirmedFromInquiry };
    const submissions = await this.prisma.inquiry_wizard_submissions.findMany({
      where: { inquiry_id: inquiryId },
      orderBy: { submitted_at: 'asc' },
      select: { responses: true },
    });
    const confirmed = submissions.reduce<number | undefined>((latest, submission) => {
      return confirmedGuestCountFromResponses(submission.responses) ?? latest;
    }, confirmedFromInquiry);
    const venue = readDayWideVenueFromSubmissions(submissions);
    return { eventDate, guestCount: confirmed, venueName: venue.name, venueAddress: venue.address };
  }

  /**
   * A package day with fewer than two activities is a stub. Copy the active
   * event-day presets that are missing so the wedding day has its timeline.
   * Days that already have a real activity list are left alone.
   */
  private async ensurePackageDayPresets(
    prisma: Prisma.TransactionClient | PrismaService,
    ped: {
      id: number;
      package_id: number;
      event_day: {
        activity_presets: Array<{
          name: string;
          description: string | null;
          location_label: string | null;
          color: string | null;
          icon: string | null;
          default_start_time: string | null;
          default_duration_minutes: number | null;
          order_index: number;
          moments: Array<{ name: string; description: string | null; duration_seconds: number; order_index: number }>;
        }>;
      } | null;
    },
  ) {
    const presets = ped.event_day?.activity_presets ?? [];
    if (presets.length < 2) return;

    const existing = await prisma.packageActivity.findMany({
      where: { package_event_day_id: ped.id },
      select: { id: true, name: true, end_time: true },
    });
    if (existing.length >= 2) {
      await this.fillMissingPackageMoments(prisma, ped.id, presets);
      return;
    }

    const names = new Set(existing.map((activity) => activity.name.trim().toLowerCase()));
    for (const preset of presets) {
      const key = preset.name.trim().toLowerCase();
      if (names.has(key)) continue;
      const duration = preset.default_duration_minutes ?? 60;
      const activity = await prisma.packageActivity.create({
        data: {
          package_id: ped.package_id,
          package_event_day_id: ped.id,
          name: preset.name,
          description: preset.description,
          location_label: preset.location_label,
          color: preset.color,
          icon: preset.icon,
          start_time: preset.default_start_time,
          end_time: addMinutesToClock(preset.default_start_time, duration),
          duration_minutes: duration,
          order_index: preset.order_index,
        },
      });
      if (preset.moments.length > 0) {
        await prisma.packageActivityMoment.createMany({
          data: preset.moments.map((moment, index) => ({
            package_activity_id: activity.id,
            name: moment.name,
            description: moment.description,
            duration_seconds: moment.duration_seconds,
            order_index: index,
          })),
        });
      }
      names.add(key);
    }

    const presetOrder = new Map(presets.map((preset) => [preset.name.trim().toLowerCase(), preset]));
    const activities = await prisma.packageActivity.findMany({
      where: { package_event_day_id: ped.id },
      select: { id: true, name: true, end_time: true, start_time: true },
    });
    for (const activity of activities) {
      const preset = presetOrder.get(activity.name.trim().toLowerCase());
      if (!preset) continue;
      const duration = preset.default_duration_minutes ?? 60;
      await prisma.packageActivity.update({
        where: { id: activity.id },
        data: {
          order_index: preset.order_index,
          start_time: activity.start_time || preset.default_start_time,
          end_time: activity.end_time || addMinutesToClock(preset.default_start_time, duration),
          duration_minutes: duration,
          location_label: preset.location_label,
          color: preset.color,
          icon: preset.icon,
        },
      });
    }
  }

  /** Activities copied without their preset moments still receive those moments. */
  private async fillMissingPackageMoments(
    prisma: Prisma.TransactionClient | PrismaService,
    packageEventDayId: number,
    presets: Array<{ name: string; moments: Array<{ name: string; description: string | null; duration_seconds: number; order_index: number }> }>,
  ) {
    const presetByName = new Map(presets.map((preset) => [preset.name.trim().toLowerCase(), preset]));
    const activities = await prisma.packageActivity.findMany({
      where: { package_event_day_id: packageEventDayId },
      select: { id: true, name: true, _count: { select: { moments: true } } },
    });
    for (const activity of activities) {
      if (activity._count.moments > 0) continue;
      const preset = presetByName.get(activity.name.trim().toLowerCase());
      if (!preset || preset.moments.length === 0) continue;
      await prisma.packageActivityMoment.createMany({
        data: preset.moments.map((moment, index) => ({
          package_activity_id: activity.id,
          name: moment.name,
          description: moment.description,
          duration_seconds: moment.duration_seconds,
          order_index: moment.order_index ?? index,
        })),
      });
    }
  }

  /**
   * Delete ALL instance schedule rows owned by a project or inquiry.
   * Must run inside a transaction. Respects FK order (children first).
   */
  private async _deleteInstanceData(
    tx: Prisma.TransactionClient,
    owner: { project_id: number } | { inquiry_id: number },
  ) {
    const where = owner as Record<string, number>;

    // Junction / assignment tables first (they reference the entity tables)
    await tx.projectLocationActivityAssignment.deleteMany({
      where: { project_location_slot: where },
    });
    await tx.projectDaySubjectActivity.deleteMany({
      where: { project_day_subject: where },
    });
    await tx.projectCrewSlotActivity.deleteMany({
      where: { project_crew_slot: where },
    });

    // Equipment (references crew slot)
    await tx.projectCrewSlotEquipment.deleteMany({
      where: { project_crew_slot: where },
    });

    // Film scene schedules (references film)
    await tx.projectFilmSceneSchedule.deleteMany({
      where: { project_film: where },
    });

    // Entity tables
    await tx.projectActivityMoment.deleteMany({ where });
    await tx.projectDaySubject.deleteMany({ where });
    await tx.projectLocationSlot.deleteMany({ where });
    await tx.projectCrewSlot.deleteMany({ where });
    await tx.projectFilm.deleteMany({ where });
    await tx.projectActivity.deleteMany({ where });
    await tx.projectEventDay.deleteMany({ where });

    this.logger.debug(`Deleted all instance data for ${JSON.stringify(owner)}`);
  }

  private async _reassignProjectTasksFromCrew(
    tx: Prisma.TransactionClient,
    projectId: number,
  ) {
    const crewSlots = await tx.projectCrewSlot.findMany({
      where: { project_id: projectId, crew_id: { not: null } },
      select: {
        crew_id: true,
        job_role_id: true,
      },
    });

    if (crewSlots.length === 0) {
      await tx.project_tasks.updateMany({
        where: { project_id: projectId, is_active: true },
        data: { assigned_to_id: null },
      });
      return;
    }

    const crewRoleRows = await tx.crewJobRole.findMany({
      where: {
        crew_id: { in: crewSlots.map((slot) => slot.crew_id!) },
      },
      include: {
        payment_bracket: { select: { level: true } },
      },
    });

    const validAssignments = new Set(
      crewRoleRows.map((row) => `${row.crew_id}-${row.job_role_id}`),
    );
    const roleToCrew = new Map<number, Array<{ crewId: number; bracketLevel: number }>>();

    for (const slot of crewSlots) {
      const crewId = slot.crew_id;
      const jobRoleId = slot.job_role_id;
      if (!crewId || !jobRoleId) continue;
      if (!validAssignments.has(`${crewId}-${jobRoleId}`)) continue;

      const bracketLevel =
        crewRoleRows.find(
          (row) => row.crew_id === crewId && row.job_role_id === jobRoleId,
        )?.payment_bracket?.level ?? 0;

      if (!roleToCrew.has(jobRoleId)) {
        roleToCrew.set(jobRoleId, []);
      }
      const list = roleToCrew.get(jobRoleId)!;
      if (!list.some((entry) => entry.crewId === crewId)) {
        list.push({ crewId, bracketLevel });
      }
    }

    for (const [, list] of roleToCrew) {
      list.sort((left, right) => left.bracketLevel - right.bracketLevel);
    }

    const pickCrewForBracket = (
      roleId: number,
      taskBracketLevel: number | null,
    ): number | null => {
      const list = roleToCrew.get(roleId);
      if (!list || list.length === 0) return null;
      if (list.length === 1) return list[0].crewId;
      if (taskBracketLevel === null || taskBracketLevel <= 0) {
        return list[0].crewId;
      }

      let best = list[0];
      let bestDistance = Math.abs(best.bracketLevel - taskBracketLevel);
      for (const candidate of list) {
        const distance = Math.abs(candidate.bracketLevel - taskBracketLevel);
        if (
          distance < bestDistance ||
          (distance === bestDistance && candidate.bracketLevel < best.bracketLevel)
        ) {
          best = candidate;
          bestDistance = distance;
        }
      }

      return best.crewId;
    };

    const tasks = await tx.project_tasks.findMany({
      where: { project_id: projectId, is_active: true },
      select: {
        id: true,
        resolved_job_role_id: true,
        task_library: {
          select: {
            default_job_role_id: true,
          },
        },
        resolved_bracket: {
          select: {
            level: true,
          },
        },
      },
    });

    await Promise.all(
      tasks.map((task) => {
        const roleId = task.task_library?.default_job_role_id ?? task.resolved_job_role_id;
        if (!roleId) {
          return Promise.resolve(null);
        }

        const assignedToId = pickCrewForBracket(roleId, task.resolved_bracket?.level ?? null);
        return tx.project_tasks.update({
          where: { id: task.id },
          data: { assigned_to_id: assignedToId },
        });
      }),
    );
  }

  private async _reassignInquiryTasksFromCrew(
    tx: Prisma.TransactionClient,
    inquiryId: number,
  ) {
    const crewSlots = await tx.projectCrewSlot.findMany({
      select: {
        crew_id: true,
        job_role_id: true,
      },
    });

    if (crewSlots.length === 0) {
      await tx.inquiry_tasks.updateMany({
        where: { inquiry_id: inquiryId, is_active: true, is_task_group: false },
        data: { assigned_to_id: null },
      });
      return;
    }

    const crewRoleRows = await tx.crewJobRole.findMany({
      where: {
        crew_id: { in: crewSlots.map((slot) => slot.crew_id!) },
      },
      include: {
        payment_bracket: { select: { level: true } },
      },
    });

    const validAssignments = new Set(
      crewRoleRows.map((row) => `${row.crew_id}-${row.job_role_id}`),
    );
    const roleToCrew = new Map<number, Array<{ crewId: number; bracketLevel: number }>>();

    for (const slot of crewSlots) {
      const crewId = slot.crew_id;
      const jobRoleId = slot.job_role_id;
      if (!crewId || !jobRoleId) continue;
      if (!validAssignments.has(`${crewId}-${jobRoleId}`)) continue;

      const bracketLevel =
        crewRoleRows.find(
          (row) => row.crew_id === crewId && row.job_role_id === jobRoleId,
        )?.payment_bracket?.level ?? 0;

      if (!roleToCrew.has(jobRoleId)) {
        roleToCrew.set(jobRoleId, []);
      }
      const list = roleToCrew.get(jobRoleId)!;
      if (!list.some((entry) => entry.crewId === crewId)) {
        list.push({ crewId, bracketLevel });
      }
    }

    for (const [, list] of roleToCrew) {
      list.sort((left, right) => left.bracketLevel - right.bracketLevel);
    }

    const pickCrewForRole = (roleId: number): number | null => {
      const list = roleToCrew.get(roleId);
      if (!list || list.length === 0) return null;
      return list[0].crewId;
    };

    const tasks = await tx.inquiry_tasks.findMany({
      where: { inquiry_id: inquiryId, is_active: true, is_task_group: false },
      select: {
        id: true,
        job_role_id: true,
      },
    });

    await Promise.all(
      tasks.map((task) => {
        const roleId = task.job_role_id;
        if (!roleId) {
          return Promise.resolve(null);
        }

        const assignedToId = pickCrewForRole(roleId);
        return tx.inquiry_tasks.update({
          where: { id: task.id },
          data: { assigned_to_id: assignedToId },
        });
      }),
    );
  }

  /**
   * After cloning, check if the inquiry already has a submitted INTAKE-stage
   * Inquiry Wizard submission. If so, prefill newly-created location slot
   * names and subject real_names from its responses.
   */
  private async _prefillFromInquiryWizard(
    prisma: Prisma.TransactionClient | PrismaService,
    inquiryId: number,
    _brandId: number | null,
  ) {
    const submission = await prisma.inquiry_wizard_submissions.findFirst({
      where: {
        inquiry_id: inquiryId,
        status: 'submitted',
        template: { stage: InquiryWizardStage.INTAKE },
      },
      select: { responses: true },
      orderBy: { submitted_at: 'desc' },
    });

    const responses = (submission?.responses ?? {}) as Record<string, unknown>;

    const inquiry = await prisma.inquiries.findUnique({
      where: { id: inquiryId },
      select: {
        contact: { select: { first_name: true, last_name: true } },
      },
    });

    const emptySlots = await prisma.projectLocationSlot.findMany({
      where: { inquiry_id: inquiryId, name: null, location_id: null },
      include: {
        activity_assignments: {
          include: { project_activity: { select: { name: true } } },
        },
      },
    });

    let locationsFilled = 0;
    for (const slot of emptySlots) {
      const assignedNames = slot.activity_assignments
        .map((a) => a.project_activity?.name ?? '')
        .filter(Boolean);
      const place = slotTextFromWizard(responses, assignedNames);
      if (!place) continue;
      await prisma.projectLocationSlot.update({
        where: { id: slot.id },
        data: {
          name: place.name,
          ...(place.address ? { address: place.address } : {}),
        },
      });
      locationsFilled++;
    }

    // ── Prefill subject real names ───────────────────────────────
    const contactFirstName =
      ((responses['contact_first_name'] as string | undefined)?.trim()) ||
      inquiry?.contact?.first_name || '';
    const contactLastName =
      ((responses['contact_last_name'] as string | undefined)?.trim()) ||
      inquiry?.contact?.last_name || '';
    const contactFullName = [contactFirstName, contactLastName].filter(Boolean).join(' ');

    const contactRole = ((responses['contact_role'] as string | undefined) ?? '').toLowerCase().trim();
    const partnerName = ((responses['partner_name'] as string | undefined) ?? '').trim();

    const emptySubjects = await prisma.projectDaySubject.findMany({
      where: { inquiry_id: inquiryId, real_name: null },
      orderBy: { order_index: 'asc' },
    });

    let subjectsFilled = 0;
    if (contactRole && contactRole !== 'prefer not to say' && contactFullName) {
      let partnerRole: string | null = null;
      if (contactRole === 'bride') partnerRole = 'groom';
      else if (contactRole === 'groom') partnerRole = 'bride';

      for (const subject of emptySubjects) {
        const subjectLower = subject.name.toLowerCase();
        let realName: string | null = null;

        if (subjectLower.includes(contactRole)) {
          realName = contactFullName;
        } else if (partnerRole && subjectLower.includes(partnerRole) && partnerName) {
          realName = partnerName;
        }

        if (realName) {
          await prisma.projectDaySubject.update({
            where: { id: subject.id },
            data: { real_name: realName },
          });
          subjectsFilled++;
        }
      }
    }

    if (locationsFilled || subjectsFilled) {
      this.logger.log(
        `Post-clone Inquiry Wizard prefill for inquiry ${inquiryId}: ` +
          `${locationsFilled} location(s), ${subjectsFilled} subject(s)`,
      );
    }
  }
}
