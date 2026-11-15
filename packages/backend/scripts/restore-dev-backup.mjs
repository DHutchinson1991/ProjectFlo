/**
 * Restores a JSON backup into a disposable database.
 * Refuses port 51214.
 */
import { PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';

const dir = process.argv[2];
const url = process.env.DATABASE_URL || '';
if (!dir || !url) {
  console.error('Usage: DATABASE_URL=... node restore-dev-backup.mjs <backup-dir>');
  process.exit(1);
}
if (url.includes('51214')) {
  console.error('Refusing to restore onto the development database');
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url } } });
const manifest = JSON.parse(await readFile(`${dir}/manifest.json`, 'utf8'));

function quoteIdent(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) throw new Error(`Unsafe identifier: ${name}`);
  return `"${name}"`;
}

try {
  await prisma.$executeRawUnsafe('SET session_replication_role = replica');
  const names = manifest.tables
    .map((table) => table.name)
    .filter((name) => name !== '_prisma_migrations')
    .map(quoteIdent)
    .join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${names} RESTART IDENTITY CASCADE`);
  let inserted = 0;
  for (const table of manifest.tables) {
    if (table.name === '_prisma_migrations' || table.rows === 0) continue;
    const body = await readFile(`${dir}/${table.file}`, 'utf8');
    const ident = quoteIdent(table.name);
    await prisma.$executeRawUnsafe(
      `INSERT INTO ${ident} SELECT * FROM json_populate_recordset(NULL::${ident}, $1::json)`,
      body,
    );
    inserted += table.rows;
    console.log(`${table.name} ${table.rows}`);
  }
  await prisma.$executeRawUnsafe('SET session_replication_role = DEFAULT');
  console.log(`inserted ${inserted}`);
} catch (error) {
  console.error(error.message || error);
  process.exit(1);
} finally {
  await prisma.$disconnect();
}
