/**
 * Confirms the JSON backup matches the live development database.
 * Read-only. Refuses any URL that is not port 51214.
 */
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const dir = process.argv[2];
if (!dir) {
  console.error('Usage: node verify-dev-backup.mjs <backup-dir>');
  process.exit(1);
}
if (!(process.env.DATABASE_URL || '').includes('51214')) {
  console.error('Refusing to verify against a database that is not local port 51214');
  process.exit(1);
}

const prisma = new PrismaClient();

function quoteIdent(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) throw new Error(`Unsafe identifier: ${name}`);
  return `"${name}"`;
}

const manifest = JSON.parse(await readFile(`${dir}/manifest.json`, 'utf8'));
let mismatches = 0;
for (const table of manifest.tables) {
  const body = await readFile(`${dir}/${table.file}`);
  const sha = createHash('sha256').update(body).digest('hex');
  const parsed = JSON.parse(body.toString());
  const ident = quoteIdent(table.name);
  const counted = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM ${ident}`);
  const finger = await prisma.$queryRawUnsafe(
    `SELECT md5(coalesce(string_agg(md5(row_to_json(t)::text), '' ORDER BY md5(row_to_json(t)::text)), '')) AS fingerprint FROM ${ident} t`,
  );
  const ok =
    sha === table.sha256 &&
    parsed.length === table.rows &&
    counted[0].n === table.rows &&
    finger[0].fingerprint === table.fingerprint;
  if (!ok) {
    mismatches += 1;
    console.log('MISMATCH', table.name, {
      shaOk: sha === table.sha256,
      fileRows: parsed.length,
      live: counted[0].n,
      finger: finger[0].fingerprint,
      expected: table.fingerprint,
    });
  }
}

const project133 = JSON.parse(await readFile(`${dir}/projects.json`, 'utf8')).find((row) => row.id === 133);
const links = await prisma.$queryRawUnsafe(`
  SELECT
    count(*)::int AS moments,
    count(package_activity_moment_id)::int AS with_moment,
    count(*) FILTER (WHERE package_activity_moment_id IS NULL AND source_activity_id IS NOT NULL)::int AS activity_only,
    count(*) FILTER (WHERE package_activity_moment_id IS NULL AND source_activity_id IS NULL)::int AS no_source
  FROM film_scene_moments
`);
const beats = await prisma.$queryRawUnsafe(`
  SELECT
    count(*)::int AS beats,
    count(*) FILTER (WHERE source_moment_id IS NOT NULL OR source_activity_id IS NOT NULL OR source_scene_id IS NOT NULL)::int AS linked,
    count(*) FILTER (WHERE source_moment_id IS NULL AND source_activity_id IS NULL AND source_scene_id IS NULL)::int AS no_source
  FROM film_scene_beats
`);
const projectMoments = await prisma.$queryRawUnsafe(`
  SELECT
    count(*)::int AS moments,
    count(source_moment_id)::int AS with_library_moment
  FROM project_film_scene_moments
`);
const projectBeats = await prisma.$queryRawUnsafe(`
  SELECT
    count(*)::int AS beats,
    count(source_beat_id)::int AS with_library_beat
  FROM project_film_scene_beats
`);
const setups = await prisma.$queryRawUnsafe(`
  SELECT id, moment_id, audio_track_ids, graphics_enabled FROM moment_recording_setups
`);
const projectSetups = await prisma.$queryRawUnsafe(`
  SELECT count(*)::int AS n,
    count(*) FILTER (WHERE cardinality(audio_track_ids) > 0)::int AS with_audio,
    count(*) FILTER (WHERE graphics_enabled)::int AS with_graphics
  FROM project_moment_recording_setups
`);

console.log(JSON.stringify({
  mismatches,
  tables: manifest.tables.length,
  project133: project133 ? { id: project133.id, name: project133.project_name } : null,
  links: links[0],
  beats: beats[0],
  projectMoments: projectMoments[0],
  projectBeats: projectBeats[0],
  setups,
  projectSetups: projectSetups[0],
}, null, 2));

await prisma.$disconnect();
if (mismatches > 0 || !project133) process.exit(1);
