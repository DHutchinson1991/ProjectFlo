/**
 * Recoverable JSON backup of the local development database.
 * Read-only. Refuses any URL that is not port 51214.
 */
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const OUT = process.argv[2];
if (!OUT) {
  console.error('Usage: node backup-dev-db.mjs <output-dir>');
  process.exit(1);
}

const url = process.env.DATABASE_URL || '';
if (!url.includes('51214')) {
  console.error('Refusing to back up a database that is not local port 51214');
  process.exit(1);
}

const prisma = new PrismaClient();

function quoteIdent(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`Unsafe identifier: ${name}`);
  }
  return `"${name}"`;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const tables = await prisma.$queryRawUnsafe(`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `);

  const manifest = {
    createdAt: new Date().toISOString(),
    port: 51214,
    tables: [],
  };

  for (const row of tables) {
    const name = row.tablename;
    const ident = quoteIdent(name);
    const counted = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM ${ident}`);
    const n = counted[0].n;
    const finger = await prisma.$queryRawUnsafe(`
      SELECT md5(coalesce(string_agg(md5(row_to_json(t)::text), '' ORDER BY md5(row_to_json(t)::text)), '')) AS fingerprint
      FROM ${ident} t
    `);
    const dumped = await prisma.$queryRawUnsafe(`
      SELECT coalesce(json_agg(row_to_json(t)), '[]'::json) AS rows
      FROM ${ident} t
    `);
    const body = JSON.stringify(dumped[0].rows);
    const file = `${name}.json`;
    await writeFile(path.join(OUT, file), body);
    const sha = createHash('sha256').update(body).digest('hex');
    manifest.tables.push({
      name,
      rows: n,
      fingerprint: finger[0].fingerprint,
      sha256: sha,
      file,
    });
    console.log(`${name} ${n}`);
  }

  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`tables ${manifest.tables.length}`);
  console.log(`rows ${manifest.tables.reduce((sum, table) => sum + table.rows, 0)}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
