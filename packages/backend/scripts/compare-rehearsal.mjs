import { PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';

const dir = process.argv[2];
const url = process.env.DATABASE_URL || '';
if (url.includes('51214')) {
  console.error('This comparison is for the rehearsal database');
  process.exit(1);
}
const prisma = new PrismaClient({ datasources: { db: { url } } });
const manifest = JSON.parse(await readFile(`${dir}/manifest.json`, 'utf8'));
const watched = [
  'projects',
  'film_scene_moments',
  'film_scene_beats',
  'moment_recording_setups',
  'project_moment_recording_setups',
  'project_film_scene_moments',
  'project_film_scene_beats',
  'package_activity_moments',
  'project_activity_moments',
  'contracts',
  'invoices',
  'inquiries',
];
const counts = {};
for (const name of watched) {
  const rows = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${name}"`);
  const expected = manifest.tables.find((table) => table.name === name).rows;
  counts[name] = { live: rows[0].n, backup: expected, ok: rows[0].n === expected };
}
const project = await prisma.$queryRawUnsafe(`SELECT id, project_name FROM projects WHERE id = 133`);
const links = await prisma.$queryRawUnsafe(`
  SELECT link_state::text AS state, count(*)::int AS n
  FROM film_scene_moments GROUP BY 1 ORDER BY 1
`).catch(() => null);
const projectLinks = await prisma.$queryRawUnsafe(`
  SELECT link_state::text AS state, count(*)::int AS n
  FROM project_film_scene_moments GROUP BY 1 ORDER BY 1
`).catch(() => null);
const audio = await prisma.$queryRawUnsafe(`
  SELECT id, audio_track_ids, coverage_origin::text AS origin
  FROM moment_recording_setups
`).catch(async () => prisma.$queryRawUnsafe(`SELECT id, audio_track_ids FROM moment_recording_setups`));
console.log(JSON.stringify({ counts, project: project[0], links, projectLinks, audio }, null, 2));
await prisma.$disconnect();
