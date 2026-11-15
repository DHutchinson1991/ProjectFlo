import { PrismaClient } from '@prisma/client';

const url = process.env.DATABASE_URL || '';
if (!url.includes('51214')) {
  console.error('Development check only');
  process.exit(1);
}
const prisma = new PrismaClient();
const project = await prisma.$queryRawUnsafe(`SELECT id, project_name FROM projects WHERE id = 133`);
const migrations = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM _prisma_migrations`);
const links = await prisma.$queryRawUnsafe(`
  SELECT link_state::text AS state, count(*)::int AS n FROM film_scene_moments GROUP BY 1 ORDER BY 1
`);
const projectLinks = await prisma.$queryRawUnsafe(`
  SELECT link_state::text AS state, count(*)::int AS n FROM project_film_scene_moments GROUP BY 1 ORDER BY 1
`);
const beats = await prisma.$queryRawUnsafe(`
  SELECT link_state::text AS state, count(*)::int AS n FROM project_film_scene_beats GROUP BY 1 ORDER BY 1
`);
const audio = await prisma.$queryRawUnsafe(`
  SELECT id, audio_track_ids, coverage_origin::text AS origin FROM moment_recording_setups
`);
const projectAudio = await prisma.$queryRawUnsafe(`
  SELECT count(*)::int AS n,
    count(*) FILTER (WHERE coverage_origin = 'SAVED')::int AS saved,
    count(*) FILTER (WHERE cardinality(audio_track_ids) > 0)::int AS with_audio
  FROM project_moment_recording_setups
`);
const moments = await prisma.$queryRawUnsafe(`
  SELECT count(*)::int AS n,
    count(*) FILTER (WHERE coverage_mode = 'INHERIT')::int AS inheriting,
    count(*) FILTER (WHERE removed_at IS NULL)::int AS still_scheduled,
    count(project_activity_moment_id)::int AS rewritten_links
  FROM project_activity_moments pam
  LEFT JOIN project_film_scene_moments pfm ON false
`);
const activityMoments = await prisma.$queryRawUnsafe(`
  SELECT count(*)::int AS n,
    count(*) FILTER (WHERE coverage_mode = 'INHERIT')::int AS inheriting,
    count(*) FILTER (WHERE removed_at IS NULL)::int AS present
  FROM project_activity_moments
`);
const filmLinks = await prisma.$queryRawUnsafe(`
  SELECT count(project_activity_moment_id)::int AS filled FROM project_film_scene_moments
`);
console.log(JSON.stringify({
  migrations: migrations[0].n,
  project: project[0],
  links,
  projectLinks,
  beats,
  audio,
  projectAudio: projectAudio[0],
  activityMoments: activityMoments[0],
  filledProjectLinks: filmLinks[0].filled,
}, null, 2));
await prisma.$disconnect();
