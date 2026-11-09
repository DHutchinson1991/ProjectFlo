import { FilmType, Prisma, PrismaClient, SceneType } from '@prisma/client';
import {
  weddingDayFilmActivities,
  type WeddingFilmActivity,
  type WeddingFilmMoment,
} from './wedding-day-activities';

type Db = PrismaClient | Prisma.TransactionClient;

const HIGHLIGHT_NAME = 'Highlight Film';
const FEATURE_NAME = 'Feature Film';

export type WeddingFilmTemplateKey = string;

export function highlightTemplateKey(): string {
  return 'highlight';
}

export function featureTemplateKey(): string {
  return 'feature';
}

export function activityTemplateKey(activityName: string): string {
  return `activity:${activityName}`;
}

export function activityFilmName(activityName: string): string {
  return `${activityName} Film`;
}

export function isCeremonyFilmName(name: string): boolean {
  return name === activityFilmName('Ceremony');
}

/** Title shown until the studio renames this copy. */
export function weddingFilmDisplayTitle(film: {
  name: string;
  title?: string | null;
  camera_count?: number | null;
}): string {
  if (film.title && film.title.trim()) return film.title.trim();
  if (isCeremonyFilmName(film.name) && (film.camera_count ?? 0) > 1) {
    return `${film.name} · ${film.camera_count} cameras`;
  }
  return film.name;
}

function keyMoments(activity: WeddingFilmActivity): WeddingFilmMoment[] {
  return activity.moments.filter((moment) => moment.key);
}

function activityMoments(activity: WeddingFilmActivity): WeddingFilmMoment[] {
  return [
    ...activity.moments.filter((moment) => moment.key),
    ...activity.moments.filter((moment) => !moment.key),
  ];
}

async function writeScene(
  db: Db,
  filmId: number,
  name: string,
  orderIndex: number,
  mode: SceneType,
  moments: WeddingFilmMoment[],
) {
  const duration = moments.reduce((sum, moment) => sum + moment.durationSeconds, 0);
  const scene = await db.filmScene.create({
    data: {
      film_id: filmId,
      name,
      mode,
      order_index: orderIndex,
      duration_seconds: duration || null,
      shot_count: moments.length || null,
    },
  });

  for (let index = 0; index < moments.length; index += 1) {
    const moment = moments[index];
    await db.sceneMoment.create({
      data: {
        film_scene_id: scene.id,
        name: moment.name,
        order_index: index,
        duration: moment.durationSeconds,
      },
    });
    await db.sceneBeat.create({
      data: {
        film_scene_id: scene.id,
        name: moment.name,
        order_index: index,
        shot_count: 1,
        duration_seconds: Math.max(1, moment.durationSeconds),
      },
    });
  }
}

async function ensureFilm(
  db: Db,
  brandId: number,
  name: string,
  filmType: FilmType,
  writeScenes: (filmId: number) => Promise<void>,
) {
  const existing = await db.film.findFirst({
    where: { brand_id: brandId, name },
    select: { id: true, _count: { select: { scenes: true } } },
  });
  if (existing && existing._count.scenes > 0) return existing.id;

  const filmId = existing
    ? existing.id
    : (await db.film.create({
        data: { brand_id: brandId, name, film_type: filmType },
        select: { id: true },
      })).id;

  await writeScenes(filmId);
  return filmId;
}

const templateEnsure = new Map<number, Promise<void>>();

/**
 * Library templates only. They are not attached to the Wedding package.
 * A second run does not add another film or another copy of a scene.
 */
export function ensureWeddingFilmTemplates(db: Db, brandId: number) {
  const current = templateEnsure.get(brandId);
  if (current) return current;
  const run = writeWeddingFilmTemplates(db, brandId).finally(() => {
    templateEnsure.delete(brandId);
  });
  templateEnsure.set(brandId, run);
  return run;
}

async function writeWeddingFilmTemplates(db: Db, brandId: number) {
  const activities = weddingDayFilmActivities();

  await ensureFilm(db, brandId, HIGHLIGHT_NAME, FilmType.MONTAGE, async (filmId) => {
    for (let index = 0; index < activities.length; index += 1) {
      const activity = activities[index];
      await writeScene(db, filmId, activity.name, index, SceneType.MONTAGE, keyMoments(activity));
    }
  });

  await ensureFilm(db, brandId, FEATURE_NAME, FilmType.FEATURE, async (filmId) => {
    for (let index = 0; index < activities.length; index += 1) {
      const activity = activities[index];
      await writeScene(db, filmId, activity.name, index, SceneType.MOMENTS, keyMoments(activity));
    }
  });

  for (const activity of activities) {
    await ensureFilm(db, brandId, activityFilmName(activity.name), FilmType.ACTIVITY, async (filmId) => {
      await writeScene(db, filmId, activity.name, 0, SceneType.MOMENTS, activityMoments(activity));
    });
  }
}

export async function resolveWeddingFilmTemplate(db: Db, brandId: number, key: string) {
  await ensureWeddingFilmTemplates(db, brandId);
  const activities = weddingDayFilmActivities();

  let name: string | null = null;
  if (key === highlightTemplateKey()) name = HIGHLIGHT_NAME;
  else if (key === featureTemplateKey()) name = FEATURE_NAME;
  else if (key.startsWith('activity:')) {
    const activityName = key.slice('activity:'.length);
    if (activities.some((activity) => activity.name === activityName)) {
      name = activityFilmName(activityName);
    }
  }
  if (!name) return null;

  return db.film.findFirst({
    where: { brand_id: brandId, name },
    select: { id: true, name: true, film_type: true },
  });
}

export function weddingFilmTemplateCatalog() {
  const activities = weddingDayFilmActivities();
  return [
    { key: highlightTemplateKey(), name: HIGHLIGHT_NAME, filmType: FilmType.MONTAGE, activityName: null as string | null },
    { key: featureTemplateKey(), name: FEATURE_NAME, filmType: FilmType.FEATURE, activityName: null },
    ...activities.map((activity) => ({
      key: activityTemplateKey(activity.name),
      name: activityFilmName(activity.name),
      filmType: FilmType.ACTIVITY,
      activityName: activity.name,
    })),
  ];
}
