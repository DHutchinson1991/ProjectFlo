import { PrismaClient } from '@prisma/client';

const url = process.argv[2];
if (!url || url.includes('51214/projectflo')) {
  console.error('Refusing the development database URL');
  process.exit(1);
}
const prisma = new PrismaClient({ datasources: { db: { url } } });
try {
  const rows = await prisma.$queryRawUnsafe('SELECT datname FROM pg_database ORDER BY datname');
  console.log(rows.map((row) => row.datname).join('\n'));
} catch (error) {
  console.error(error.message);
  process.exit(1);
} finally {
  await prisma.$disconnect();
}
