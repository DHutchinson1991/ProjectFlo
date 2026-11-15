import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { projectMomentMusicData, projectSceneMusicData } from '../../content/music/project-music-copy';

/**
 * Owner target for film cloning — exactly one of projectId or inquiryId must be set.
 */
export interface FilmCloneTarget {
  projectId?: number;
  inquiryId?: number;
  projectFilmId: number; // The ProjectFilm row that owns the cloned content
}

/**
 * ProjectFilmCloneService
 *
 * Deep-clones all film content (scenes, moments, beats, tracks, subjects,
 * locations, equipment, camera assignments) from a library Film into
 * independent instance tables owned by a project or inquiry.
 *
 * After cloning, the data is fully decoupled from the library film —
 * edits to either side never propagate.
 *
 * Entity copy order (respecting FK dependencies):
 *   1. FilmTimelineTrack       → ProjectFilmTimelineTrack
 *   2. PackageDaySubject       → ProjectFilmSubject
 *   3. FilmLocation            → ProjectFilmLocation
 *   4. FilmEquipmentAssignment → ProjectFilmEquipmentAssignment
 *   5. FilmScene               → ProjectFilmScene
 *   6. SceneMoment             → ProjectFilmSceneMoment
 *   7. SceneBeat               → ProjectFilmSceneBeat
 *   8. MomentSubjects          → ProjectFilmSceneSubject (computed from moments)
 *   9. FilmSceneLocation       → ProjectFilmSceneLocation
 *  10. SceneRecordingSetup + SceneCameraAssignment → instance copies
 *  11. MomentRecordingSetup + CameraSubjectAssignment → instance copies
 *  12. BeatRecordingSetup      → instance copy
 *  13. Remap ProjectFilmSceneSchedule.scene_id → instance scene
 */
@Injectable()
export class ProjectFilmCloneService {
  private readonly logger = new Logger(ProjectFilmCloneService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Deep-clone all film content for a specific ProjectFilm entry.
   * Safe to call within an existing transaction (pass `tx`) or standalone.
   */
  async cloneFilmContent(
    target: FilmCloneTarget,
    filmId: number,
    tx?: Prisma.TransactionClient,
  ) {
    if (!target.projectId && !target.inquiryId) {
      throw new BadRequestException('FilmCloneTarget must specify either projectId or inquiryId');
    }
    if (target.projectId && target.inquiryId) {
      throw new BadRequestException('FilmCloneTarget cannot specify both projectId and inquiryId');
    }
    const prisma = tx ?? this.prisma;
    return this._cloneFilmContent(prisma, target, filmId);
  }

  private async copyBookedMusic(write: () => Promise<unknown>) {
    try {
      await write();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/projectSceneMusic|projectMomentMusic|project_scene_music|project_moment_music|reading 'create'|does not exist/i.test(message)) {
        this.logger.warn('Booked music was not copied because that table is not available yet.');
        return;
      }
      throw error;
    }
  }

  private _ownerFields(target: FilmCloneTarget) {
    return target.projectId
      ? { project_id: target.projectId }
      : { inquiry_id: target.inquiryId };
  }

  private async _cloneFilmContent(
    prisma: Prisma.TransactionClient | PrismaService,
    target: FilmCloneTarget,
    filmId: number,
  ) {
    const ownerLabel = target.projectId
      ? `project ${target.projectId}`
      : `inquiry ${target.inquiryId}`;
    const ownerFields = this._ownerFields(target);
    const projectFilmId = target.projectFilmId;

    this.logger.log(`Cloning film ${filmId} content → ${ownerLabel} (ProjectFilm ${projectFilmId})`);

    // Idempotent: conversion retries / re-open must not duplicate instance scenes.
    const existingSceneCount = await prisma.projectFilmScene.count({
      where: { project_film_id: projectFilmId },
    });
    if (existingSceneCount > 0) {
      this.logger.debug(
        `  Skipping deep clone for ProjectFilm ${projectFilmId}: ${existingSceneCount} instance scene(s) already exist`,
      );
      return {
        summary: {
          owner_id: target.projectId ?? target.inquiryId,
          owner_type: target.projectId ? 'project' : 'inquiry',
          source_film_id: filmId,
          project_film_id: projectFilmId,
          tracks_created: 0,
          subjects_created: 0,
          locations_created: 0,
          equipment_created: 0,
          scenes_created: existingSceneCount,
          skipped: true,
        },
        trackMap: new Map<number, number>(),
        subjectMap: new Map<number, number>(),
        locationMap: new Map<number, number>(),
        sceneMap: new Map<number, number>(),
      };
    }

    // ── 1. Clone FilmTimelineTrack → ProjectFilmTimelineTrack ──────
    const tracks = await prisma.filmTimelineTrack.findMany({
      where: { film_id: filmId },
      orderBy: { order_index: 'asc' },
    });

    const trackMap = new Map<number, number>(); // library track ID → instance track ID

    for (const track of tracks) {
      const instanceTrack = await prisma.projectFilmTimelineTrack.create({
        data: {
          ...ownerFields,
          project_film_id: projectFilmId,
          source_track_id: track.id,
          name: track.name,
          type: track.type,
          order_index: track.order_index,
          is_active: track.is_active,
          is_unmanned: track.is_unmanned,
          crew_id: track.crew_id,
        },
      });
      trackMap.set(track.id, instanceTrack.id);
    }

    this.logger.debug(`  Tracks cloned: ${trackMap.size}`);

    // ── 2. Clone PackageDaySubject → ProjectFilmSubject ──────────────
    const pf = await prisma.packageFilm.findFirst({
      where: { film_id: filmId },
      select: { package_id: true },
    });
    const subjects = pf
      ? await prisma.packageDaySubject.findMany({
          where: { package_id: pf.package_id },
          orderBy: { id: 'asc' },
        })
      : [];

    const subjectMap = new Map<number, number>(); // PackageDaySubject.id → ProjectFilmSubject.id

    for (const subject of subjects) {
      const instanceSubject = await prisma.projectFilmSubject.create({
        data: {
          ...ownerFields,
          project_film_id: projectFilmId,
          source_subject_id: subject.id,
          name: subject.name,
          role_template_id: subject.role_template_id,
        },
      });
      subjectMap.set(subject.id, instanceSubject.id);
    }

    this.logger.debug(`  Subjects cloned: ${subjectMap.size}`);

    // ── 3. Clone FilmLocation → ProjectFilmLocation ────────────────
    const locations = await prisma.filmLocation.findMany({
      where: { film_id: filmId },
      orderBy: { id: 'asc' },
    });

    const locationMap = new Map<number, number>();

    for (const location of locations) {
      const instanceLocation = await prisma.projectFilmLocation.create({
        data: {
          ...ownerFields,
          project_film_id: projectFilmId,
          source_location_id: location.id,
          location_id: location.location_id,
          notes: location.notes,
        },
      });
      locationMap.set(location.id, instanceLocation.id);
    }

    this.logger.debug(`  Locations cloned: ${locationMap.size}`);

    // ── 4. Clone FilmEquipmentAssignment → ProjectFilmEquipmentAssignment
    const equipmentAssignments = await prisma.filmEquipmentAssignment.findMany({
      where: { film_id: filmId },
      orderBy: { id: 'asc' },
    });

    let equipmentCopied = 0;
    for (const eq of equipmentAssignments) {
      await prisma.projectFilmEquipmentAssignment.create({
        data: {
          ...ownerFields,
          project_film_id: projectFilmId,
          source_assignment_id: eq.id,
          equipment_id: eq.equipment_id,
          quantity: eq.quantity,
          notes: eq.notes,
        },
      });
      equipmentCopied++;
    }

    this.logger.debug(`  Equipment assignments cloned: ${equipmentCopied}`);

    // ── 5. Clone FilmScene → ProjectFilmScene ──────────────────────
    const scenes = await prisma.filmScene.findMany({
      where: { film_id: filmId },
      orderBy: { order_index: 'asc' },
      include: {
        moments: {
          orderBy: { order_index: 'asc' },
          include: {
            recording_setup: {
              include: { camera_assignments: true },
            },
            subjects: true,
            moment_music: true,
          },
        },
        scene_music: true,
        beats: {
          orderBy: { order_index: 'asc' },
          include: {
            recording_setup: true,
          },
        },
        location_assignment: true,
        recording_setup: {
          include: { camera_assignments: true },
        },
      },
    });

    const sceneMap = new Map<number, number>(); // library scene ID → instance scene ID

    for (const scene of scenes) {
      const instanceScene = await prisma.projectFilmScene.create({
        data: {
          ...ownerFields,
          project_film_id: projectFilmId,
          source_scene_id: scene.id,
          scene_template_id: scene.scene_template_id,
          name: scene.name,
          mode: scene.mode,
          shot_count: scene.shot_count,
          duration_seconds: scene.duration_seconds,
          order_index: scene.order_index,
        },
      });
      sceneMap.set(scene.id, instanceScene.id);
      const sceneMusic = projectSceneMusicData(instanceScene.id, scene.scene_music);
      if (sceneMusic) await this.copyBookedMusic(() => prisma.projectSceneMusic.create({ data: sceneMusic }));

      // ── 6. Clone SceneMoment → ProjectFilmSceneMoment ───────────
      const momentMap = new Map<number, number>();
      for (const moment of scene.moments) {
        const instanceMoment = await prisma.projectFilmSceneMoment.create({
          data: {
            ...ownerFields,
            project_scene_id: instanceScene.id,
            source_moment_id: moment.id,
            name: moment.name,
            description: moment.description,
            order_index: moment.order_index,
            duration: moment.duration,
          },
        });
        momentMap.set(moment.id, instanceMoment.id);
        const momentMusic = projectMomentMusicData(instanceMoment.id, moment.moment_music);
        if (momentMusic) await this.copyBookedMusic(() => prisma.projectMomentMusic.create({ data: momentMusic }));

        // Clone moment subjects
        for (const ms of moment.subjects) {
          const instanceSubjectId = subjectMap.get(ms.subject_id);
          if (instanceSubjectId) {
            await prisma.projectFilmSceneMomentSubject.create({
              data: {
                project_moment_id: instanceMoment.id,
                project_film_subject_id: instanceSubjectId,
                priority: ms.priority,
                notes: ms.notes,
              },
            });
          }
        }

        // Clone moment recording setup + camera assignments
        if (moment.recording_setup) {
          const mrs = moment.recording_setup;
          const instanceMRS = await prisma.projectMomentRecordingSetup.create({
            data: {
              project_moment_id: instanceMoment.id,
              audio_track_ids: mrs.audio_track_ids.map(id => trackMap.get(id) ?? id),
              graphics_enabled: mrs.graphics_enabled,
              graphics_title: mrs.graphics_title,
              coverage_origin: mrs.coverage_origin,
            },
          });

          for (const ca of mrs.camera_assignments) {
            const instanceTrackId = trackMap.get(ca.track_id);
            if (instanceTrackId) {
              await prisma.projectCameraSubjectAssignment.create({
                data: {
                  recording_setup_id: instanceMRS.id,
                  track_id: instanceTrackId,
                  subject_ids: ca.subject_ids.map(id => subjectMap.get(id) ?? id),
                  shot_type: ca.shot_type,
                },
              });
            }
          }
        }
      }

      // ── 7. Clone SceneBeat → ProjectFilmSceneBeat ───────────────
      for (const beat of scene.beats) {
        const instanceBeat = await prisma.projectFilmSceneBeat.create({
          data: {
            ...ownerFields,
            project_scene_id: instanceScene.id,
            source_beat_id: beat.id,
            name: beat.name,
            order_index: beat.order_index,
            shot_count: beat.shot_count,
            duration_seconds: beat.duration_seconds,
            ...(beat.notes ? { notes: beat.notes } : {}),
          },
        });

        // Clone beat recording setup
        if (beat.recording_setup) {
          await prisma.projectBeatRecordingSetup.create({
            data: {
              project_beat_id: instanceBeat.id,
              camera_track_ids: beat.recording_setup.camera_track_ids.map(id => trackMap.get(id) ?? id),
              audio_track_ids: beat.recording_setup.audio_track_ids.map(id => trackMap.get(id) ?? id),
              graphics_enabled: beat.recording_setup.graphics_enabled,
            },
          });
        }
      }

      // ── 8. Clone scene subjects → ProjectFilmSceneSubject (from moment subjects) ─────
      const seenSubjects = new Set<number>();
      for (const moment of scene.moments) {
        for (const ms of (moment.subjects || [])) {
          if (seenSubjects.has(ms.subject_id)) continue;
          seenSubjects.add(ms.subject_id);
          const instanceSubjectId = subjectMap.get(ms.subject_id);
          if (instanceSubjectId) {
            await prisma.projectFilmSceneSubject.create({
              data: {
                project_scene_id: instanceScene.id,
                project_film_subject_id: instanceSubjectId,
                priority: ms.priority,
                notes: ms.notes,
              },
            });
          }
        }
      }

      // ── 9. Clone FilmSceneLocation → ProjectFilmSceneLocation ───
      if (scene.location_assignment) {
        await prisma.projectFilmSceneLocation.create({
          data: {
            project_scene_id: instanceScene.id,
            location_id: scene.location_assignment.location_id,
            source_scene_location_id: scene.location_assignment.id,
          },
        });
      }

      // ── 10. Clone SceneRecordingSetup + SceneCameraAssignment ────
      if (scene.recording_setup) {
        const srs = scene.recording_setup;
        const instanceSRS = await prisma.projectSceneRecordingSetup.create({
          data: {
            project_scene_id: instanceScene.id,
            audio_track_ids: srs.audio_track_ids.map(id => trackMap.get(id) ?? id),
            graphics_enabled: srs.graphics_enabled,
          },
        });

        for (const ca of srs.camera_assignments) {
          const instanceTrackId = trackMap.get(ca.track_id);
          if (instanceTrackId) {
            await prisma.projectSceneCameraAssignment.create({
              data: {
                recording_setup_id: instanceSRS.id,
                track_id: instanceTrackId,
                subject_ids: ca.subject_ids.map(id => subjectMap.get(id) ?? id),
                project_scene_id: instanceScene.id,
              },
            });
          }
        }
      }
    }

    this.logger.debug(`  Scenes cloned: ${sceneMap.size}`);

    // ── 11. Remap ProjectFilmSceneSchedule.scene_id ────────────────
    // Update existing scene schedules to point at instance scenes
    // (The schedule rows already exist from the package clone step)
    const existingSchedules = await prisma.projectFilmSceneSchedule.findMany({
      where: { project_film_id: projectFilmId },
    });

    let schedulesRemapped = 0;
    for (const schedule of existingSchedules) {
      const instanceSceneId = sceneMap.get(schedule.scene_id);
      if (instanceSceneId) {
        // Note: We don't remap scene_id here since it's a FK to FilmScene
        // The schedule already has the correct scene_id reference
        // This is for future use if we want to point to instance scenes
        schedulesRemapped++;
      }
    }

    this.logger.debug(`  Scene schedules found: ${schedulesRemapped}`);

    // ── Summary ────────────────────────────────────────────────────
    const summary = {
      owner_id: target.projectId ?? target.inquiryId,
      owner_type: target.projectId ? 'project' : 'inquiry',
      source_film_id: filmId,
      project_film_id: projectFilmId,
      tracks_created: trackMap.size,
      subjects_created: subjectMap.size,
      locations_created: locationMap.size,
      equipment_created: equipmentCopied,
      scenes_created: sceneMap.size,
    };

    this.logger.log(
      `Film ${filmId} → ${ownerLabel} content clone complete: ` +
        JSON.stringify(summary),
    );

    return {
      summary,
      trackMap,
      subjectMap,
      locationMap,
      sceneMap,
    };
  }
}
