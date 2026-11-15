import { Prisma } from '@prisma/client';
import { PrismaService } from '../../platform/prisma/prisma.service';

type Db = PrismaService | Prisma.TransactionClient;

/**
 * Points a new booking's film edits at that booking's own scheduled moments.
 * Rows that already have a project moment link are left alone, so an existing
 * wedding is not retargeted.
 */
export async function linkClonedFilmUsages(
  db: Db,
  owner: { projectId?: number; inquiryId?: number },
) {
  const ownerWhere = owner.projectId
    ? { project_id: owner.projectId }
    : { inquiry_id: owner.inquiryId };
  const scheduled = await db.projectActivityMoment.findMany({
    where: { ...ownerWhere, removed_at: null, source_package_moment_id: { not: null } },
    select: { id: true, source_package_moment_id: true },
  });
  const byPackageMoment = new Map(scheduled.map((moment) => [moment.source_package_moment_id as number, moment.id]));

  const filmMoments = await db.projectFilmSceneMoment.findMany({
    where: { ...ownerWhere, project_activity_moment_id: null, source_moment_id: { not: null } },
    select: { id: true, source_moment: { select: { package_activity_moment_id: true, link_state: true } } },
  });
  for (const usage of filmMoments) {
    const packageMomentId = usage.source_moment?.package_activity_moment_id;
    const projectMomentId = packageMomentId ? byPackageMoment.get(packageMomentId) : undefined;
    if (projectMomentId) {
      await db.projectFilmSceneMoment.update({
        where: { id: usage.id },
        data: { project_activity_moment_id: projectMomentId, link_state: 'LINKED' },
      });
    } else if (usage.source_moment?.link_state === 'NEEDS_REVIEW') {
      await db.projectFilmSceneMoment.update({
        where: { id: usage.id },
        data: { link_state: 'NEEDS_REVIEW' },
      });
    }
  }

  const beats = await db.projectFilmSceneBeat.findMany({
    where: { ...ownerWhere, project_activity_moment_id: null, source_beat_id: { not: null } },
    select: { id: true, source_beat: { select: { source_moment_id: true, link_state: true } } },
  });
  for (const beat of beats) {
    const packageMomentId = beat.source_beat?.source_moment_id;
    const projectMomentId = packageMomentId ? byPackageMoment.get(packageMomentId) : undefined;
    if (projectMomentId) {
      await db.projectFilmSceneBeat.update({
        where: { id: beat.id },
        data: { project_activity_moment_id: projectMomentId, link_state: 'LINKED' },
      });
    } else if (beat.source_beat?.link_state === 'NEEDS_REVIEW') {
      await db.projectFilmSceneBeat.update({
        where: { id: beat.id },
        data: { link_state: 'NEEDS_REVIEW' },
      });
    }
  }

  const scenes = await db.projectFilmScene.findMany({
    where: { ...ownerWhere, source_scene_id: { not: null } },
    select: { id: true, source_scene_id: true },
  });
  for (const scene of scenes) {
    const sources = await db.sceneAudioSource.findMany({ where: { scene_id: scene.source_scene_id! } });
    for (const source of sources) {
      const alreadyCopied = await db.projectSceneAudioSource.findFirst({
        where: { project_scene_id: scene.id, source_audio_source_id: source.id },
        select: { id: true },
      });
      if (alreadyCopied) continue;
      const projectMomentId = source.source_moment_id ? byPackageMoment.get(source.source_moment_id) : undefined;
      await db.projectSceneAudioSource.create({
        data: {
          project_scene_id: scene.id,
          source_audio_source_id: source.id,
          source_type: source.source_type,
          project_activity_moment_id: projectMomentId ?? null,
          track_type: source.track_type,
          start_offset_seconds: source.start_offset_seconds,
          duration_seconds: source.duration_seconds,
          order_index: source.order_index,
          notes: source.notes,
          link_state: projectMomentId ? 'LINKED' : source.link_state === 'NEEDS_REVIEW' ? 'NEEDS_REVIEW' : source.link_state,
        },
      });
    }
  }
}
