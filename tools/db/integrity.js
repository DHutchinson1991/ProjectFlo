'use strict';

/**
 * Read-only integrity measurements shared by backup verification, restore checks and the
 * PGlite → PostgreSQL transfer. Every query is a SELECT.
 */

const { quoteIdent } = require('./lib');

/** Records whose presence and content are checked by name after every restore. */
const KEY_RECORDS = [
    { table: 'brands', label: 'Moonrise brand', where: `name ILIKE '%moonrise%'` },
    { table: 'inquiries', label: 'inquiry 298 (booked wedding)', where: 'id = 298' },
    { table: 'inquiries', label: 'inquiry 630', where: 'id = 630' },
    { table: 'projects', label: 'project 133', where: 'id = 133' },
    { table: 'contracts', label: 'contract 166 (signed)', where: 'id = 166' },
];

const CATALOG = {
    columns: `SELECT table_name || '.' || column_name || ' ' || udt_name || ' null=' || is_nullable
                     || ' default=' || coalesce(column_default, '') || ' len=' || coalesce(character_maximum_length::text, '')
                     || ' prec=' || coalesce(numeric_precision::text, '') || ',' || coalesce(numeric_scale::text, '') AS item
              FROM information_schema.columns WHERE table_schema = 'public'`,
    constraints: `SELECT rel.relname || ' ' || c.conname || ' ' || c.contype::text || ' ' || pg_get_constraintdef(c.oid) AS item
                  FROM pg_constraint c JOIN pg_class rel ON rel.oid = c.conrelid JOIN pg_namespace n ON n.oid = c.connamespace
                  WHERE n.nspname = 'public'`,
    indexes: `SELECT indexdef AS item FROM pg_indexes WHERE schemaname = 'public'`,
    enums: `SELECT t.typname || ':' || string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS item
            FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE n.nspname = 'public' GROUP BY t.typname`,
    sequences: `SELECT sequencename || ' ' || data_type || ' inc=' || increment_by AS item FROM pg_sequences WHERE schemaname = 'public'`,
};

async function tableNames(client) {
    const { rows } = await client.query(`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`);
    return rows.map((r) => r.table_name);
}

async function tableFingerprint(client, table) {
    const { rows } = await client.query(
        `SELECT count(*)::int AS rows, md5(coalesce(string_agg(md5(t::text), '' ORDER BY md5(t::text)), '')) AS hash FROM public.${quoteIdent(table)} t`,
    );
    return { table, rows: rows[0].rows, hash: rows[0].hash };
}

async function catalog(client) {
    const out = {};
    for (const [name, sql] of Object.entries(CATALOG)) out[name] = (await client.query(sql)).rows.map((r) => r.item).sort();
    return out;
}

async function sequencePositions(client) {
    const { rows } = await client.query(`
        SELECT c.table_name, c.column_name, pg_get_serial_sequence(format('%I.%I', 'public', c.table_name), c.column_name) AS seq
        FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.column_default LIKE 'nextval%'`);
    const behind = [];
    for (const r of rows) {
        if (!r.seq) continue;
        const max = (await client.query(`SELECT max(${quoteIdent(r.column_name)})::bigint AS m FROM public.${quoteIdent(r.table_name)}`)).rows[0].m;
        const seq = (await client.query(`SELECT last_value::bigint AS v, is_called FROM ${r.seq}`)).rows[0];
        const next = seq.is_called ? Number(seq.v) + 1 : Number(seq.v);
        if (max !== null && next <= Number(max)) behind.push({ table: r.table_name, column: r.column_name, max: Number(max), next });
    }
    return { checked: rows.length, behind };
}

async function orphanForeignKeys(client) {
    const { rows: fks } = await client.query(`
        SELECT c.conname, src.relname AS src, tgt.relname AS tgt,
               array(SELECT a.attname FROM unnest(c.conkey) WITH ORDINALITY k(n, i) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n ORDER BY k.i)::text[] AS src_cols,
               array(SELECT a.attname FROM unnest(c.confkey) WITH ORDINALITY k(n, i) JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n ORDER BY k.i)::text[] AS tgt_cols
        FROM pg_constraint c
        JOIN pg_class src ON src.oid = c.conrelid JOIN pg_class tgt ON tgt.oid = c.confrelid
        JOIN pg_namespace n ON n.oid = c.connamespace
        WHERE c.contype = 'f' AND n.nspname = 'public'`);
    const orphans = [];
    for (const fk of fks) {
        const notNull = fk.src_cols.map((col) => `s.${quoteIdent(col)} IS NOT NULL`).join(' AND ');
        const join = fk.src_cols.map((col, i) => `t.${quoteIdent(fk.tgt_cols[i])} = s.${quoteIdent(col)}`).join(' AND ');
        const n = (await client.query(`SELECT count(*)::int AS n FROM public.${quoteIdent(fk.src)} s WHERE ${notNull}
            AND NOT EXISTS (SELECT 1 FROM public.${quoteIdent(fk.tgt)} t WHERE ${join})`)).rows[0].n;
        if (n) orphans.push({ constraint: fk.conname, table: fk.src, rows: n });
    }
    return { checked: fks.length, orphans };
}

async function migrationRows(client) {
    const { rows } = await client.query(
        'SELECT migration_name, checksum, finished_at, rolled_back_at, applied_steps_count, logs FROM public._prisma_migrations ORDER BY migration_name',
    );
    return rows.map((r) => ({ ...r, finished_at: r.finished_at && new Date(r.finished_at).toISOString(), rolled_back_at: r.rolled_back_at && new Date(r.rolled_back_at).toISOString() }));
}

async function keyRecords(client) {
    const out = [];
    for (const rec of KEY_RECORDS) {
        try {
            const { rows } = await client.query(`SELECT md5(t::text) AS hash FROM public.${quoteIdent(rec.table)} t WHERE ${rec.where} ORDER BY 1`);
            out.push({ label: rec.label, found: rows.length, hash: rows.map((r) => r.hash).join(',') });
        } catch (error) {
            out.push({ label: rec.label, found: 0, error: error.message });
        }
    }
    return out;
}

/** Everything a restore must reproduce, measured from one consistent view of a database. */
async function measure(client, { fingerprints = true } = {}) {
    const tables = await tableNames(client);
    const perTable = [];
    for (const t of tables) perTable.push(fingerprints ? await tableFingerprint(client, t) : { table: t });
    return {
        tables: perTable,
        totalRows: perTable.reduce((n, t) => n + (t.rows || 0), 0),
        catalog: await catalog(client),
        migrations: await migrationRows(client),
        keyRecords: await keyRecords(client),
    };
}

function diffLists(a, b) {
    const sa = new Set(a);
    const sb = new Set(b);
    return { onlySource: a.filter((x) => !sb.has(x)), onlyTarget: b.filter((x) => !sa.has(x)) };
}

/** Pure comparison of two `measure` results. */
function compareMeasurements(expected, actual) {
    const tableDiff = diffLists(expected.tables.map((t) => t.table), actual.tables.map((t) => t.table));
    const actualByName = new Map(actual.tables.map((t) => [t.table, t]));
    const rowMismatches = expected.tables
        .filter((t) => {
            const a = actualByName.get(t.table);
            return !a || a.rows !== t.rows || a.hash !== t.hash;
        })
        .map((t) => ({ table: t.table, expected: t.rows, actual: actualByName.get(t.table)?.rows ?? null }));
    const catalogDiffs = {};
    for (const name of Object.keys(CATALOG)) {
        const d = diffLists(expected.catalog[name], actual.catalog[name]);
        catalogDiffs[name] = { expected: expected.catalog[name].length, actual: actual.catalog[name].length, differences: d.onlySource.length + d.onlyTarget.length, sample: [...d.onlySource, ...d.onlyTarget].slice(0, 5) };
    }
    const migrationsIdentical = JSON.stringify(expected.migrations) === JSON.stringify(actual.migrations);
    const keyMismatches = expected.keyRecords.filter((k, i) => actual.keyRecords[i]?.hash !== k.hash || actual.keyRecords[i]?.found !== k.found).map((k) => k.label);
    const catalogTotal = Object.values(catalogDiffs).reduce((n, c) => n + c.differences, 0);
    return {
        pass: !tableDiff.onlySource.length && !tableDiff.onlyTarget.length && !rowMismatches.length && !catalogTotal && migrationsIdentical && !keyMismatches.length,
        tables: { expected: expected.tables.length, actual: actual.tables.length, ...tableDiff },
        rows: { expected: expected.totalRows, actual: actual.totalRows, tablesMismatched: rowMismatches.length, sample: rowMismatches.slice(0, 10) },
        catalog: catalogDiffs,
        migrations: { expected: expected.migrations.length, actual: actual.migrations.length, identical: migrationsIdentical },
        keyRecords: { checked: expected.keyRecords.length, mismatched: keyMismatches },
    };
}

async function nonPublicObjects(client) {
    const { rows } = await client.query(`
        SELECT 'schema ' || nspname AS item FROM pg_namespace
         WHERE nspname NOT LIKE 'pg\\_%' AND nspname NOT IN ('public', 'information_schema')
        UNION ALL
        SELECT 'trigger ' || tgname FROM pg_trigger WHERE NOT tgisinternal`);
    return rows.map((r) => r.item);
}

module.exports = {
    KEY_RECORDS,
    catalog,
    compareMeasurements,
    keyRecords,
    measure,
    migrationRows,
    nonPublicObjects,
    orphanForeignKeys,
    sequencePositions,
    tableFingerprint,
    tableNames,
};
