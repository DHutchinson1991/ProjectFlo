import { PrismaClient } from '@prisma/client';

const url = process.env.DATABASE_URL || '';
if (!url.includes('51214')) {
  console.error('This check only runs against port 51214');
  process.exit(1);
}
const prisma = new PrismaClient();
const migrations = await prisma.$queryRawUnsafe(
  `SELECT count(*)::int AS n FROM _prisma_migrations`,
);
const names = await prisma.$queryRawUnsafe(
  `SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`,
);
const project = await prisma.$queryRawUnsafe(
  `SELECT id, project_name FROM projects WHERE id = 133`,
);
const column = await prisma.$queryRawUnsafe(
  `SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'package_activity_moments' AND column_name = 'coverage_mode'`,
);
console.log(JSON.stringify({
  migrations: migrations[0].n,
  hasNew: names.some((row) => String(row.migration_name).includes('moment_coverage')),
  project: project[0],
  coverageColumn: column[0].n,
}, null, 2));
await prisma.$disconnect();
if (migrations[0].n !== 15 || column[0].n !== 0 || !project[0]) process.exit(1);
