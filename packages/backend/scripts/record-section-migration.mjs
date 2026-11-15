/**
 * Record the already-executed section migration on local port 51214.
 * Refuses every other port. Does not change activity, moment, or film rows.
 */
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const url = process.env.DATABASE_URL || '';
if (!url.includes('127.0.0.1:51214') && !url.includes('localhost:51214')) {
  console.error('Refusing to record a migration on a database that is not local port 51214');
  process.exit(1);
}

const prisma = new PrismaClient();
const sql = readFileSync(new URL('../prisma/migrations/20261114120000_optional_schedule_sections/migration.sql', import.meta.url));
const checksum = createHash('sha256').update(sql).digest('hex');

async function main() {
  const tables = await prisma.$queryRawUnsafe(`
    SELECT to_regclass('public.package_schedule_sections')::text AS package_sections,
           to_regclass('public.project_schedule_sections')::text AS project_sections,
           to_regclass('public.day_blueprint_sections')::text AS blueprint_sections
  `);
  const existing = await prisma.$queryRawUnsafe(`
    SELECT migration_name FROM _prisma_migrations WHERE migration_name = '20261114120000_optional_schedule_sections'
  `);
  if (existing.length === 0) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO _prisma_migrations
        (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
      VALUES
        (gen_random_uuid()::text, '${checksum}', NOW(), '20261114120000_optional_schedule_sections', NULL, NULL, NOW(), 1)
    `);
  }

  const package595 = await prisma.$queryRawUnsafe(`
    SELECT a.id, a.name, a.section_id, a.coverage_slots,
           (SELECT count(*)::int FROM package_activity_moments m WHERE m.package_activity_id = a.id) AS moments
    FROM package_activities a
    WHERE a.package_id = 595
    ORDER BY a.order_index
  `);
  const project133 = await prisma.$queryRawUnsafe(`
    SELECT
      (SELECT count(*)::int FROM project_film_scenes s
        JOIN project_films f ON f.id = s.project_film_id
        WHERE f.project_id = 133) AS scenes,
      (SELECT count(*)::int FROM project_activities WHERE project_id = 133 AND section_id IS NOT NULL) AS sectioned
  `);
  const sectioned = await prisma.$queryRawUnsafe(`
    SELECT
      (SELECT count(*)::int FROM package_activities WHERE section_id IS NOT NULL) AS package_sectioned,
      (SELECT count(*)::int FROM project_activities WHERE section_id IS NOT NULL) AS project_sectioned,
      (SELECT count(*)::int FROM package_schedule_sections) AS package_sections,
      (SELECT count(*)::int FROM project_schedule_sections) AS project_sections
  `);
  console.log(JSON.stringify({ tables: tables[0], recorded: existing.length === 0, checksum, package595, project133: project133[0], sectioned: sectioned[0] }, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
