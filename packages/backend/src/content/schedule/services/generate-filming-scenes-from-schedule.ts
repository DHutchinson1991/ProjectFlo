import { Prisma, SceneType } from '@prisma/client';
import { assignPrimaryCameraToNewLibraryMoment } from '../../moments/assign-primary-camera';
import { PrismaService } from '../../../platform/prisma/prisma.service';

type Db = PrismaService | Prisma.TransactionClient;

export type GeneratedFilmingScene = {
  id: number;
  name: string;
  packageActivityId: number;
};

export type GenerateFilmingScenesResult = {
  filmId: number;
  forkedFilmId: number | null;
  created: number;
  alreadyCovered: number;
  momentsCopied: number;
  activityCount: number;
  scenes: GeneratedFilmingScene[];
};

type ContentsItem = {
  type?: string;
  referenceId?: number | null;
  config?: {
    linked_film_id?: number | null;
    package_film_id?: number | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

/**
 * Explicit package action: one filming scene per schedule activity that is not
 * already linked. Never updates booked project films. If the film is shared
 * with another package, scenes are written on a copy owned by this package.
 */
export async function generateFilmingScenesFromSchedule(
  prisma: Db,
  packageFilmId: number,
): Promise<GenerateFilmingScenesResult> {
  const run = (db: Db) => generateFilmingScenesFromScheduleInDb(db, packageFilmId);
  if ('$transaction' in prisma && typeof prisma.$transaction === 'function') {
    return prisma.$transaction(run, { timeout: 20000 });
  }
  return run(prisma);
}

async function generateFilmingScenesFromScheduleInDb(
  prisma: Db,
  packageFilmId: number,
): Promise<GenerateFilmingScenesResult> {
  const packageFilm = await prisma.packageFilm.findUnique({
    where: { id: packageFilmId },
    include: {
      package: { select: { id: true, name: true, contents: true } },
      film: { select: { id: true, name: true, brand_id: true, film_type: true, montage_preset_id: true, target_duration_min: true, target_duration_max: true } },
    },
  });
  if (!packageFilm) {
    throw new Error(`Package film ${packageFilmId} not found`);
  }

  let filmId = packageFilm.film_id;
  let forkedFilmId: number | null = null;

  // Scenes are created from activities. A section is only a heading and is not a scene.
  const activities = await prisma.packageActivity.findMany({
    where: { package_id: packageFilm.package_id },
    include: {
      package_event_day: { select: { order_index: true } },
      moments: { orderBy: { order_index: 'asc' } },
    },
  });
  activities.sort((a, b) => {
    const day = a.package_event_day.order_index - b.package_event_day.order_index;
    if (day !== 0) return day;
    return a.order_index - b.order_index;
  });

  const schedules = await prisma.packageFilmSceneSchedule.findMany({
    where: { package_film_id: packageFilmId },
    select: { package_activity_id: true, scene_id: true },
  });
  const coveredActivityIds = new Set(
    schedules.map((row) => row.package_activity_id).filter((id): id is number => id != null),
  );
  const uncovered = activities.filter((activity) => !coveredActivityIds.has(activity.id));
  if (uncovered.length === 0) {
    return {
      filmId,
      forkedFilmId: null,
      created: 0,
      alreadyCovered: activities.length,
      activityCount: activities.length,
      momentsCopied: 0,
      scenes: [],
    };
  }

  const sharedUses = await prisma.packageFilm.count({
    where: { film_id: filmId, id: { not: packageFilmId } },
  });
  if (sharedUses > 0) {
    filmId = await forkFilmForPackage(prisma, packageFilm);
    forkedFilmId = filmId;
  }

  const existingScenes = await prisma.filmScene.findMany({
    where: { film_id: filmId },
    select: { id: true, name: true, source_activity_id: true, order_index: true },
  });
  const sceneByActivity = new Map<number, number>();
  const usedSceneIds = new Set(schedules.map((row) => row.scene_id));
  for (const scene of existingScenes) {
    if (scene.source_activity_id != null && !sceneByActivity.has(scene.source_activity_id)) {
      sceneByActivity.set(scene.source_activity_id, scene.id);
    }
  }

  let nextOrder = existingScenes.reduce((max, scene) => Math.max(max, scene.order_index), -1) + 1;
  let created = 0;
  let alreadyCovered = 0;
  let momentsCopied = 0;
  const scenes: GeneratedFilmingScene[] = [];

  for (const activity of activities) {
    if (coveredActivityIds.has(activity.id)) {
      alreadyCovered += 1;
      continue;
    }

    let sceneId = sceneByActivity.get(activity.id) ?? null;
    if (sceneId == null) {
      const named = existingScenes.find((scene) =>
        scene.name.trim().toLowerCase() === activity.name.trim().toLowerCase()
        && !usedSceneIds.has(scene.id),
      );
      if (named) {
        sceneId = named.id;
        usedSceneIds.add(named.id);
        if (named.source_activity_id == null) {
          await prisma.filmScene.update({
            where: { id: named.id },
            data: { source_activity_id: activity.id },
          });
        }
      }
    }
    if (sceneId == null) {
      const durationSeconds = activity.duration_minutes
        ? activity.duration_minutes * 60
        : activity.moments.reduce((sum, moment) => sum + (moment.duration_seconds || 0), 0) || null;
      const scene = await prisma.filmScene.create({
        data: {
          film_id: filmId,
          name: activity.name,
          mode: SceneType.MOMENTS,
          duration_seconds: durationSeconds,
          order_index: nextOrder,
          source_activity_id: activity.id,
        },
        select: { id: true },
      });
      nextOrder += 1;
      sceneId = scene.id;
      created += 1;
      usedSceneIds.add(sceneId);
      existingScenes.push({
        id: sceneId,
        name: activity.name,
        source_activity_id: activity.id,
        order_index: nextOrder - 1,
      });

      for (const [index, moment] of activity.moments.entries()) {
        const createdMoment = await prisma.sceneMoment.create({
          data: {
            film_scene_id: sceneId,
            name: moment.name,
            description: moment.description,
            order_index: index,
            duration: moment.duration_seconds || 60,
            source_activity_id: activity.id,
            package_activity_moment_id: moment.id,
            link_state: 'LINKED',
          },
          select: { id: true },
        });
        momentsCopied += 1;
        await assignPrimaryCameraToNewLibraryMoment(prisma, filmId, createdMoment.id);
      }
    }

    await prisma.packageFilmSceneSchedule.create({
      data: {
        package_film_id: packageFilmId,
        scene_id: sceneId,
        package_activity_id: activity.id,
        scheduled_start_time: activity.start_time,
        scheduled_duration_minutes: activity.duration_minutes,
        order_index: nextOrder,
      },
    });
    coveredActivityIds.add(activity.id);
    scenes.push({ id: sceneId, name: activity.name, packageActivityId: activity.id });
  }

  return {
    filmId,
    forkedFilmId,
    created,
    alreadyCovered,
    activityCount: activities.length,
    momentsCopied,
    scenes,
  };
}

async function forkFilmForPackage(
  prisma: Db,
  packageFilm: {
    id: number;
    package_id: number;
    film_id: number;
    package: { name: string };
  },
): Promise<number> {
  const source = await prisma.film.findUnique({
    where: { id: packageFilm.film_id },
    include: {
      tracks: { orderBy: { order_index: 'asc' } },
      scenes: {
        orderBy: { order_index: 'asc' },
        include: { moments: { orderBy: { order_index: 'asc' } } },
      },
    },
  });
  if (!source) {
    throw new Error(`Film ${packageFilm.film_id} not found`);
  }

  const copy = await prisma.film.create({
    data: {
      name: `${source.name} · ${packageFilm.package.name}`,
      brand_id: source.brand_id,
      film_type: source.film_type,
      montage_preset_id: source.montage_preset_id,
      target_duration_min: source.target_duration_min,
      target_duration_max: source.target_duration_max,
    },
    select: { id: true },
  });

  if (source.tracks.length > 0) {
    await prisma.filmTimelineTrack.createMany({
      data: source.tracks.map((track) => ({
        film_id: copy.id,
        name: track.name,
        type: track.type,
        order_index: track.order_index,
        is_active: track.is_active,
        is_unmanned: track.is_unmanned,
        crew_id: track.crew_id,
      })),
    });
  }

  const sceneMap = new Map<number, number>();
  for (const scene of source.scenes) {
    const created = await prisma.filmScene.create({
      data: {
        film_id: copy.id,
        name: scene.name,
        mode: scene.mode,
        shot_count: scene.shot_count,
        duration_seconds: scene.duration_seconds,
        order_index: scene.order_index,
        source_activity_id: scene.source_activity_id,
        scene_template_id: scene.scene_template_id,
        montage_style: scene.montage_style,
        montage_bpm: scene.montage_bpm,
      },
      select: { id: true },
    });
    sceneMap.set(scene.id, created.id);
    for (const moment of scene.moments) {
      await prisma.sceneMoment.create({
        data: {
          film_scene_id: created.id,
          name: moment.name,
          description: moment.description,
          order_index: moment.order_index,
          duration: moment.duration,
          source_activity_id: moment.source_activity_id,
          package_activity_moment_id: moment.package_activity_moment_id,
        },
      });
    }
  }

  const schedules = await prisma.packageFilmSceneSchedule.findMany({
    where: { package_film_id: packageFilm.id },
  });
  for (const schedule of schedules) {
    const mapped = sceneMap.get(schedule.scene_id);
    if (mapped == null) continue;
    await prisma.packageFilmSceneSchedule.update({
      where: { id: schedule.id },
      data: { scene_id: mapped },
    });
  }

  await prisma.packageFilm.update({
    where: { id: packageFilm.id },
    data: { film_id: copy.id },
  });

  await retargetPackageContents(prisma, packageFilm.package_id, packageFilm.id, packageFilm.film_id, copy.id);
  return copy.id;
}

async function retargetPackageContents(
  prisma: Db,
  packageId: number,
  packageFilmId: number,
  oldFilmId: number,
  newFilmId: number,
) {
  const pkg = await prisma.service_packages.findUnique({
    where: { id: packageId },
    select: { contents: true },
  });
  if (!pkg?.contents || typeof pkg.contents !== 'object' || Array.isArray(pkg.contents)) return;
  const contents = pkg.contents as { items?: ContentsItem[] };
  if (!Array.isArray(contents.items)) return;

  let changed = false;
  const items = contents.items.map((item) => {
    if (item.type !== 'film') return item;
    const linked = item.config?.linked_film_id;
    const junction = item.config?.package_film_id;
    const pointsHere = junction === packageFilmId || linked === oldFilmId || item.referenceId === oldFilmId;
    if (!pointsHere) return item;
    changed = true;
    return {
      ...item,
      referenceId: item.referenceId === oldFilmId ? newFilmId : item.referenceId,
      config: {
        ...item.config,
        linked_film_id: linked === oldFilmId || linked == null ? newFilmId : linked,
        package_film_id: junction ?? packageFilmId,
      },
    };
  });
  if (!changed) return;
  await prisma.service_packages.update({
    where: { id: packageId },
    data: { contents: { ...contents, items } as Prisma.InputJsonValue },
  });
}
