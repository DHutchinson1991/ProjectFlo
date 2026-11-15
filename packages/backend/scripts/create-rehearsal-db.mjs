import { PrismaClient } from '@prisma/client';

const adminUrl = process.argv[2];
const name = process.argv[3];
if (!adminUrl || !name || adminUrl.includes('51214')) {
  console.error('Refusing to create a database from the development URL');
  process.exit(1);
}
if (!/^[a-z_]+$/.test(name)) {
  console.error('Unsafe database name');
  process.exit(1);
}
const prisma = new PrismaClient({ datasources: { db: { url: adminUrl } } });
try {
  const existing = await prisma.$queryRawUnsafe(
    `SELECT 1 FROM pg_database WHERE datname = '${name}'`,
  );
  if (existing.length > 0) {
    console.log('exists');
  } else {
    await prisma.$executeRawUnsafe(`CREATE DATABASE ${name}`);
    console.log('created');
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
} finally {
  await prisma.$disconnect();
}
