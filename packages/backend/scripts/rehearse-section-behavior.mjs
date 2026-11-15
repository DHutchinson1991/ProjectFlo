/**
 * Rolls back. Proves a section can be added and removed without dropping moments.
 * Refuses any database that is not local port 51214. Does not commit.
 */
import { PrismaClient } from '@prisma/client';

const url = process.env.DATABASE_URL || '';
if (!url.includes(':51214')) {
  console.error('Refusing a database that is not local port 51214');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRawUnsafe(`
      SELECT a.id, a.package_event_day_id, a.name
      FROM package_activities a
      WHERE a.package_id <> 595
        AND EXISTS (SELECT 1 FROM package_activity_moments m WHERE m.package_activity_id = a.id)
      ORDER BY a.id
      LIMIT 1
    `);
    const activity = rows[0];
    if (!activity) throw new Error('No activity with moments outside package 595');
    const beforeRows = await tx.$queryRawUnsafe(`
      SELECT count(*)::int AS n FROM package_activity_moments WHERE package_activity_id = ${Number(activity.id)}
    `);
    const inserted = await tx.$queryRawUnsafe(`
      INSERT INTO package_schedule_sections (package_event_day_id, name, order_index, created_at, updated_at)
      VALUES (${Number(activity.package_event_day_id)}, 'Rehearsal heading', 900, NOW(), NOW())
      RETURNING id
    `);
    const sectionId = Number(inserted[0].id);
    await tx.$executeRawUnsafe(`UPDATE package_activities SET section_id = ${sectionId} WHERE id = ${Number(activity.id)}`);
    const moved = await tx.$queryRawUnsafe(`SELECT section_id::int AS section_id FROM package_activities WHERE id = ${Number(activity.id)}`);
    await tx.$executeRawUnsafe(`UPDATE package_activities SET section_id = NULL WHERE section_id = ${sectionId}`);
    await tx.$executeRawUnsafe(`DELETE FROM package_schedule_sections WHERE id = ${sectionId}`);
    const after = await tx.$queryRawUnsafe(`
      SELECT section_id::int AS section_id,
             (SELECT count(*)::int FROM package_activity_moments m WHERE m.package_activity_id = package_activities.id) AS moments
      FROM package_activities WHERE id = ${Number(activity.id)}
    `);
    const kept = await tx.$queryRawUnsafe(`
      SELECT section_id::int AS section_id FROM package_activities WHERE package_id = 595 AND name = 'Reception'
    `);
    if (Number(moved[0].section_id) !== sectionId) throw new Error('Move did not stick');
    if (after[0].section_id !== null) throw new Error('Removal did not clear the heading');
    if (Number(after[0].moments) !== Number(beforeRows[0].n)) throw new Error('Moment count changed');
    if (kept[0]?.section_id != null) throw new Error('Package 595 gained a section');
    throw new Error(`ROLLBACK ${JSON.stringify({ activity: activity.name, moments: Number(after[0].moments) })}`);
  }).catch((error) => {
    if (String(error.message || '').startsWith('ROLLBACK ')) return error.message.slice('ROLLBACK '.length);
    throw error;
  });
  console.log(result);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
