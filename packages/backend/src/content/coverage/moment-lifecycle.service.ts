import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CoverageMode, CoverageOrigin, MomentLinkState, Prisma } from '@prisma/client';
import { normaliseCoverageSlots, tracksForCoverageSlots } from '@projectflo/shared';
import { PrismaService } from '../../platform/prisma/prisma.service';

type Db = PrismaService | Prisma.TransactionClient;

const sceneUsageInclude = {
  film_scene: {
    select: {
      id: true,
      name: true,
      mode: true,
      film: { select: { id: true, name: true } },
    },
  },
} as const;

@Injectable()
export class MomentLifecycleService {
  constructor(private readonly prisma: PrismaService) {}

  previewPackageMoment(momentId: number) {
    return this.preview(this.prisma, 'package', momentId);
  }

  previewProjectMoment(momentId: number) {
    return this.preview(this.prisma, 'project', momentId);
  }

  removePackageMoment(momentId: number) {
    return removePackageMoment(this.prisma, momentId);
  }

  removeProjectMoment(momentId: number) {
    return removeProjectMoment(this.prisma, momentId);
  }

  restorePackageMoment(momentId: number) {
    return restorePackageMoment(this.prisma, momentId);
  }

  restoreProjectMoment(momentId: number) {
    return restoreProjectMoment(this.prisma, momentId);
  }

  relinkPackageSceneMoment(sceneMomentId: number, packageMomentId: number) {
    return relinkPackageSceneMoment(this.prisma, sceneMomentId, packageMomentId);
  }

  relinkPackageBeat(beatId: number, packageMomentId: number) {
    return relinkPackageBeat(this.prisma, beatId, packageMomentId);
  }

  relinkProjectSceneMoment(sceneMomentId: number, projectMomentId: number) {
    return relinkProjectSceneMoment(this.prisma, sceneMomentId, projectMomentId);
  }

  setPackageActivityCoverage(activityId: number, slots: string[]) {
    return setPackageActivityCoverage(this.prisma, activityId, slots);
  }

  setProjectActivityCoverage(activityId: number, slots: string[]) {
    return setProjectActivityCoverage(this.prisma, activityId, slots);
  }

  setPackageMomentCoverage(momentId: number, mode: CoverageMode, slots: string[]) {
    return setPackageMomentCoverage(this.prisma, momentId, mode, slots);
  }

  setProjectMomentCoverage(momentId: number, mode: CoverageMode, slots: string[]) {
    return setProjectMomentCoverage(this.prisma, momentId, mode, slots);
  }

  restorePackageInheritance(momentId: number) {
    return setPackageMomentCoverage(this.prisma, momentId, 'INHERIT', []);
  }

  restoreProjectInheritance(momentId: number) {
    return setProjectMomentCoverage(this.prisma, momentId, 'INHERIT', []);
  }

  private async preview(db: Db, kind: 'package' | 'project', momentId: number) {
    if (kind === 'package') {
      const moment = await db.packageActivityMoment.findUnique({
        where: { id: momentId },
        select: { id: true, name: true, removed_at: true, package_activity_id: true, coverage_mode: true, custom_coverage_slots: true },
      });
      if (!moment) throw new NotFoundException('Activity moment not found');
      const [sceneMoments, beats, audio, actions, cameras, subjects, activity, targets] = await Promise.all([
        db.sceneMoment.findMany({ where: { package_activity_moment_id: momentId }, include: sceneUsageInclude }),
        db.sceneBeat.findMany({ where: { source_moment_id: momentId }, include: sceneUsageInclude }),
        db.sceneAudioSource.findMany({
          where: { source_moment_id: momentId },
          include: { scene: { select: { id: true, name: true, mode: true, film: { select: { id: true, name: true } } } } },
        }),
        db.packageActivityMomentAction.count({ where: { package_activity_moment_id: momentId } }),
        db.spaceSlotMomentCamera.count({ where: { moment_id: momentId } }),
        db.spaceSlotMomentSubject.count({ where: { moment_id: momentId } }),
        db.packageActivity.findUnique({
          where: { id: moment.package_activity_id },
          select: { id: true, name: true, coverage_slots: true, section: { select: { id: true, name: true } } },
        }),
        db.packageActivityMoment.findMany({
          where: { package_activity_id: moment.package_activity_id, removed_at: null, id: { not: momentId } },
          select: { id: true, name: true },
          orderBy: { order_index: 'asc' },
        }),
      ]);
      return {
        moment,
        activity: activity ? { id: activity.id, name: activity.name, coverage_slots: activity.coverage_slots } : null,
        section: activity?.section ?? null,
        relinkTargets: targets,
        subjectActions: actions,
        floorPlanCameras: cameras,
        floorPlanSubjects: subjects,
        films: [
          ...sceneMoments.map((usage) => filmRow(usage.id, 'moment', usage.link_state, usage.film_scene)),
          ...beats.map((usage) => filmRow(usage.id, 'beat', usage.link_state, usage.film_scene)),
          ...audio.map((usage) => filmRow(usage.id, 'audio', usage.link_state, usage.scene)),
        ],
      };
    }

    const moment = await db.projectActivityMoment.findUnique({
      where: { id: momentId },
      select: { id: true, name: true, removed_at: true, project_activity_id: true, coverage_mode: true, custom_coverage_slots: true, project_id: true },
    });
    if (!moment) throw new NotFoundException('Activity moment not found');
    const [sceneMoments, beats, audio, activity, projectTargets] = await Promise.all([
      db.projectFilmSceneMoment.findMany({
        where: { project_activity_moment_id: momentId },
        include: {
          moment_music: { select: { music_name: true, artist: true, music_type: true } },
          project_scene: { select: { ...projectSceneUsageSelect, scene_music: { select: { music_name: true, artist: true, music_type: true } } } },
        },
      }),
      db.projectFilmSceneBeat.findMany({
        where: { project_activity_moment_id: momentId },
        include: {
          project_scene: { select: { ...projectSceneUsageSelect, scene_music: { select: { music_name: true, artist: true, music_type: true } } } },
        },
      }),
      db.projectSceneAudioSource.findMany({
        where: { project_activity_moment_id: momentId },
        include: { project_scene: { select: projectSceneUsageSelect } },
      }),
      db.projectActivity.findUnique({
        where: { id: moment.project_activity_id },
        select: { id: true, name: true, coverage_slots: true, section: { select: { id: true, name: true } } },
      }),
      db.projectActivityMoment.findMany({
        where: { project_activity_id: moment.project_activity_id, removed_at: null, id: { not: momentId } },
        select: { id: true, name: true },
        orderBy: { order_index: 'asc' },
      }),
    ]);
    return {
      moment,
      activity: activity ? { id: activity.id, name: activity.name, coverage_slots: activity.coverage_slots } : null,
      section: activity?.section ?? null,
      relinkTargets: projectTargets,
      subjectActions: 0,
      floorPlanCameras: 0,
      floorPlanSubjects: 0,
      films: [
        ...sceneMoments.map((usage) => projectFilmRow(usage.id, 'moment', usage.link_state, usage.project_scene, {
          ...musicFields(usage.moment_music, usage.project_scene.scene_music),
          notes: usage.description,
          durationSeconds: usage.duration,
        })),
        ...beats.map((usage) => projectFilmRow(usage.id, 'beat', usage.link_state, usage.project_scene, {
          ...musicFields(null, usage.project_scene.scene_music),
          notes: usage.notes,
          durationSeconds: usage.duration_seconds,
        })),
        ...audio.map((usage) => projectFilmRow(usage.id, 'audio', usage.link_state, usage.project_scene)),
      ],
    };
  }
}

function filmRow(
  usageId: number,
  kind: 'moment' | 'beat' | 'audio',
  linkState: MomentLinkState,
  scene: { id: number; name: string; mode: string; film: { id: number; name: string } },
) {
  return {
    usageId,
    kind,
    linkState,
    sceneId: scene.id,
    sceneName: scene.name,
    treatment: scene.mode,
    filmId: scene.film.id,
    filmName: scene.film.name,
  };
}

const projectSceneUsageSelect = {
  id: true,
  name: true,
  mode: true,
  project_film: { select: { id: true, title: true, film: { select: { name: true } } } },
} as const;

/** Couple-facing title when one was saved. Otherwise the booked film's own name, not a generic fallback. */
export function bookedFilmLabel(film: { title?: string | null; film?: { name?: string | null } | null }): string {
  const title = film.title?.trim();
  if (title) return title;
  const name = film.film?.name?.trim();
  if (name) return name;
  return 'Wedding film';
}

function musicFields(
  momentMusic: { music_name: string; artist: string | null; music_type: string } | null,
  sceneMusic: { music_name: string; artist: string | null; music_type: string } | null,
) {
  const chosen = momentMusic?.music_name ? momentMusic : sceneMusic;
  return {
    musicName: chosen?.music_name ?? null,
    artist: chosen?.artist ?? null,
    musicType: chosen?.music_type ?? null,
    musicScope: momentMusic?.music_name ? 'moment' as const : sceneMusic?.music_name ? 'scene' as const : null,
  };
}

function projectFilmRow(
  usageId: number,
  kind: 'moment' | 'beat' | 'audio',
  linkState: MomentLinkState,
  scene: { id: number; name: string; mode: string; project_film: { id: number; title: string | null; film?: { name: string | null } | null } },
  extra: { musicName?: string | null; artist?: string | null; musicType?: string | null; musicScope?: 'moment' | 'scene' | null; notes?: string | null; durationSeconds?: number | null } = {},
) {
  return {
    usageId,
    kind,
    linkState,
    sceneId: scene.id,
    sceneName: scene.name,
    treatment: scene.mode,
    filmId: scene.project_film.id,
    filmName: bookedFilmLabel(scene.project_film),
    musicName: extra.musicName ?? null,
    artist: extra.artist ?? null,
    musicType: extra.musicType ?? null,
    musicScope: extra.musicScope ?? null,
    notes: extra.notes ?? null,
    durationSeconds: extra.durationSeconds ?? null,
  };
}

export async function removePackageMoment(db: Db, momentId: number) {
  const existing = await db.packageActivityMoment.findUnique({ where: { id: momentId } });
  if (!existing) throw new NotFoundException('Activity moment not found');
  await db.packageActivityMoment.update({ where: { id: momentId }, data: { removed_at: new Date() } });
  await db.sceneMoment.updateMany({
    where: { package_activity_moment_id: momentId },
    data: { link_state: 'NEEDS_REVIEW' },
  });
  await db.sceneBeat.updateMany({
    where: { source_moment_id: momentId },
    data: { link_state: 'NEEDS_REVIEW' },
  });
  await db.sceneAudioSource.updateMany({
    where: { source_moment_id: momentId },
    data: { link_state: 'NEEDS_REVIEW' },
  });
  return { id: momentId, removed: true };
}

export async function restorePackageMoment(db: Db, momentId: number) {
  const existing = await db.packageActivityMoment.findUnique({ where: { id: momentId } });
  if (!existing) throw new NotFoundException('Activity moment not found');
  await db.packageActivityMoment.update({ where: { id: momentId }, data: { removed_at: null } });
  await db.sceneMoment.updateMany({
    where: { package_activity_moment_id: momentId, link_state: 'NEEDS_REVIEW' },
    data: { link_state: 'LINKED' },
  });
  await db.sceneBeat.updateMany({
    where: { source_moment_id: momentId, link_state: 'NEEDS_REVIEW' },
    data: { link_state: 'LINKED' },
  });
  await db.sceneAudioSource.updateMany({
    where: { source_moment_id: momentId, link_state: 'NEEDS_REVIEW' },
    data: { link_state: 'LINKED' },
  });
  return { id: momentId, restored: true };
}

export async function removeProjectMoment(db: Db, momentId: number) {
  const existing = await db.projectActivityMoment.findUnique({ where: { id: momentId } });
  if (!existing) throw new NotFoundException('Activity moment not found');
  await db.projectActivityMoment.update({ where: { id: momentId }, data: { removed_at: new Date() } });
  await db.projectFilmSceneMoment.updateMany({
    where: { project_activity_moment_id: momentId },
    data: { link_state: 'NEEDS_REVIEW' },
  });
  await db.projectFilmSceneBeat.updateMany({
    where: { project_activity_moment_id: momentId },
    data: { link_state: 'NEEDS_REVIEW' },
  });
  await db.projectSceneAudioSource.updateMany({
    where: { project_activity_moment_id: momentId },
    data: { link_state: 'NEEDS_REVIEW' },
  });
  return { id: momentId, removed: true };
}

export async function restoreProjectMoment(db: Db, momentId: number) {
  const existing = await db.projectActivityMoment.findUnique({ where: { id: momentId } });
  if (!existing) throw new NotFoundException('Activity moment not found');
  await db.projectActivityMoment.update({ where: { id: momentId }, data: { removed_at: null } });
  await db.projectFilmSceneMoment.updateMany({
    where: { project_activity_moment_id: momentId, link_state: 'NEEDS_REVIEW' },
    data: { link_state: 'LINKED' },
  });
  await db.projectFilmSceneBeat.updateMany({
    where: { project_activity_moment_id: momentId, link_state: 'NEEDS_REVIEW' },
    data: { link_state: 'LINKED' },
  });
  await db.projectSceneAudioSource.updateMany({
    where: { project_activity_moment_id: momentId, link_state: 'NEEDS_REVIEW' },
    data: { link_state: 'LINKED' },
  });
  return { id: momentId, restored: true };
}

export async function relinkPackageSceneMoment(db: Db, sceneMomentId: number, packageMomentId: number) {
  const target = await livePackageMoment(db, packageMomentId);
  const usage = await db.sceneMoment.findUnique({ where: { id: sceneMomentId } });
  if (!usage) throw new NotFoundException('Film moment not found');
  return db.sceneMoment.update({
    where: { id: sceneMomentId },
    data: { package_activity_moment_id: target.id, link_state: 'LINKED' },
  });
}

export async function relinkPackageBeat(db: Db, beatId: number, packageMomentId: number) {
  const target = await livePackageMoment(db, packageMomentId);
  const usage = await db.sceneBeat.findUnique({ where: { id: beatId } });
  if (!usage) throw new NotFoundException('Film beat not found');
  return db.sceneBeat.update({
    where: { id: beatId },
    data: { source_moment_id: target.id, source_activity_id: target.package_activity_id, link_state: 'LINKED' },
  });
}

export async function relinkProjectSceneMoment(db: Db, sceneMomentId: number, projectMomentId: number) {
  const target = await liveProjectMoment(db, projectMomentId);
  const usage = await db.projectFilmSceneMoment.findUnique({ where: { id: sceneMomentId } });
  if (!usage) throw new NotFoundException('Film moment not found');
  return db.projectFilmSceneMoment.update({
    where: { id: sceneMomentId },
    data: { project_activity_moment_id: target.id, link_state: 'LINKED' },
  });
}

async function livePackageMoment(db: Db, momentId: number) {
  const target = await db.packageActivityMoment.findUnique({ where: { id: momentId } });
  if (!target || target.removed_at) throw new BadRequestException('Choose a moment that is still on the schedule');
  return target;
}

async function liveProjectMoment(db: Db, momentId: number) {
  const target = await db.projectActivityMoment.findUnique({ where: { id: momentId } });
  if (!target || target.removed_at) throw new BadRequestException('Choose a moment that is still on the schedule');
  return target;
}

export async function setPackageActivityCoverage(db: Db, activityId: number, slots: string[]) {
  const coverage = normaliseCoverageSlots(slots);
  const activity = await db.packageActivity.update({
    where: { id: activityId },
    data: { coverage_slots: coverage },
  });
  const moments = await db.packageActivityMoment.findMany({
    where: { package_activity_id: activityId, coverage_mode: 'INHERIT', removed_at: null },
    select: { id: true },
  });
  for (const moment of moments) {
    await syncPackageMomentFilms(db, moment.id, coverage, { overwriteSaved: false, origin: 'INHERITED' });
  }
  return activity;
}

export async function setProjectActivityCoverage(db: Db, activityId: number, slots: string[]) {
  const coverage = normaliseCoverageSlots(slots);
  const activity = await db.projectActivity.update({
    where: { id: activityId },
    data: { coverage_slots: coverage },
  });
  const moments = await db.projectActivityMoment.findMany({
    where: { project_activity_id: activityId, coverage_mode: 'INHERIT', removed_at: null },
    select: { id: true },
  });
  for (const moment of moments) {
    await syncProjectMomentFilms(db, moment.id, coverage, { overwriteSaved: false, origin: 'INHERITED' });
  }
  return activity;
}

export async function setPackageMomentCoverage(db: Db, momentId: number, mode: CoverageMode, slots: string[]) {
  const moment = await db.packageActivityMoment.findUnique({
    where: { id: momentId },
    include: { package_activity: { select: { coverage_slots: true } } },
  });
  if (!moment) throw new NotFoundException('Activity moment not found');
  const custom = mode === 'CUSTOM' ? normaliseCoverageSlots(slots) : [];
  await db.packageActivityMoment.update({
    where: { id: momentId },
    data: { coverage_mode: mode, custom_coverage_slots: custom },
  });
  const resolved = mode === 'CUSTOM' ? custom : moment.package_activity.coverage_slots;
  await syncPackageMomentFilms(db, momentId, resolved, {
    overwriteSaved: true,
    origin: mode === 'CUSTOM' ? 'SAVED' : 'INHERITED',
  });
  return { id: momentId, coverage_mode: mode, slots: resolved };
}

export async function setProjectMomentCoverage(db: Db, momentId: number, mode: CoverageMode, slots: string[]) {
  const moment = await db.projectActivityMoment.findUnique({
    where: { id: momentId },
    include: { project_activity: { select: { coverage_slots: true } } },
  });
  if (!moment) throw new NotFoundException('Activity moment not found');
  const custom = mode === 'CUSTOM' ? normaliseCoverageSlots(slots) : [];
  await db.projectActivityMoment.update({
    where: { id: momentId },
    data: { coverage_mode: mode, custom_coverage_slots: custom },
  });
  const resolved = mode === 'CUSTOM' ? custom : moment.project_activity.coverage_slots;
  await syncProjectMomentFilms(db, momentId, resolved, {
    overwriteSaved: true,
    origin: mode === 'CUSTOM' ? 'SAVED' : 'INHERITED',
  });
  return { id: momentId, coverage_mode: mode, slots: resolved };
}

async function syncPackageMomentFilms(
  db: Db,
  momentId: number,
  slots: string[],
  options: { overwriteSaved: boolean; origin: CoverageOrigin },
) {
  const usages = await db.sceneMoment.findMany({
    where: { package_activity_moment_id: momentId },
    include: { film_scene: { select: { film_id: true } }, recording_setup: true },
  });
  for (const usage of usages) {
    if (!options.overwriteSaved && usage.recording_setup?.coverage_origin === CoverageOrigin.SAVED) continue;
    const tracks = await db.filmTimelineTrack.findMany({
      where: { film_id: usage.film_scene.film_id, is_active: true },
      select: { id: true, name: true, type: true },
    });
    const mapped = tracksForCoverageSlots(tracks, slots);
    const setup = usage.recording_setup
      ? await db.momentRecordingSetup.update({
          where: { id: usage.recording_setup.id },
          data: { audio_track_ids: mapped.audioTrackIds, coverage_origin: options.origin },
        })
      : await db.momentRecordingSetup.create({
          data: {
            moment_id: usage.id,
            audio_track_ids: mapped.audioTrackIds,
            graphics_enabled: false,
            coverage_origin: options.origin,
          },
        });
    await db.cameraSubjectAssignment.deleteMany({ where: { recording_setup_id: setup.id } });
    for (const trackId of mapped.cameraTrackIds) {
      await db.cameraSubjectAssignment.create({
        data: { recording_setup_id: setup.id, track_id: trackId, subject_ids: [], enabled: true },
      });
    }
  }
}

async function syncProjectMomentFilms(
  db: Db,
  momentId: number,
  slots: string[],
  options: { overwriteSaved: boolean; origin: CoverageOrigin },
) {
  const usages = await db.projectFilmSceneMoment.findMany({
    where: { project_activity_moment_id: momentId },
    include: { project_scene: { select: { project_film_id: true } }, recording_setup: true },
  });
  for (const usage of usages) {
    if (!options.overwriteSaved && usage.recording_setup?.coverage_origin === CoverageOrigin.SAVED) continue;
    const tracks = await db.projectFilmTimelineTrack.findMany({
      where: { project_film_id: usage.project_scene.project_film_id, is_active: true },
      select: { id: true, name: true, type: true },
    });
    const mapped = tracksForCoverageSlots(tracks, slots);
    const setup = usage.recording_setup
      ? await db.projectMomentRecordingSetup.update({
          where: { id: usage.recording_setup.id },
          data: { audio_track_ids: mapped.audioTrackIds, coverage_origin: options.origin },
        })
      : await db.projectMomentRecordingSetup.create({
          data: {
            project_moment_id: usage.id,
            audio_track_ids: mapped.audioTrackIds,
            graphics_enabled: false,
            coverage_origin: options.origin,
          },
        });
    await db.projectCameraSubjectAssignment.deleteMany({ where: { recording_setup_id: setup.id } });
    for (const trackId of mapped.cameraTrackIds) {
      await db.projectCameraSubjectAssignment.create({
        data: { recording_setup_id: setup.id, track_id: trackId, subject_ids: [] },
      });
    }
  }
}
