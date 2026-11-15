const fs = require('fs');
const os = require('os');
const path = require('path');
const { classifyUrl, compareMigrationHistory, redactUrl } = require('./lib');
const { compareMeasurements } = require('./integrity');
const { selectForDeletion } = require('./backup');
const { tableHashes, upsertEnv } = require('./cutover');

describe('classifyUrl', () => {
    it('treats remote hosts as production', () => {
        expect(classifyUrl('postgresql://u:p@dpg-abc.frankfurt-postgres.render.com/projectflo').kind).toBe('production');
        expect(classifyUrl('postgresql://u:p@10.0.0.5:5432/projectflo_dev').kind).toBe('production');
    });
    it('recognises the retired prisma dev server', () => {
        expect(classifyUrl('postgres://postgres:postgres@127.0.0.1:51214/projectflo?pgbouncer=true').kind).toBe('pglite');
        expect(classifyUrl('postgres://postgres:postgres@localhost:5432/projectflo?pgbouncer=true').kind).toBe('pglite');
    });
    it('recognises the native shared database and its siblings', () => {
        expect(classifyUrl('postgresql://projectflo_app:x@127.0.0.1:5432/projectflo_dev?connection_limit=10').kind).toBe('native-dev');
        expect(classifyUrl('postgresql://projectflo_app:x@localhost:5432/projectflo_shadow').kind).toBe('native-other');
        expect(classifyUrl('postgresql://projectflo_app:x@127.0.0.1:5432/somethingelse').kind).toBe('unknown');
        expect(classifyUrl('postgresql://projectflo_app:x@127.0.0.1:5433/projectflo_dev').kind).toBe('unknown');
        expect(classifyUrl('not a url').kind).toBe('invalid');
    });
    it('redacts credentials', () => {
        expect(redactUrl('postgresql://projectflo_app:s3cret@127.0.0.1:5432/projectflo_dev')).toBe('postgresql://[credentials]@127.0.0.1:5432/projectflo_dev');
    });
});

describe('compareMigrationHistory', () => {
    const folders = [
        { name: '001_a', checksum: 'aa' },
        { name: '002_b', checksum: 'bb' },
        { name: '003_c', checksum: 'cc' },
    ];
    const row = (name, checksum, extra = {}) => ({ migration_name: name, checksum, finished_at: new Date(), rolled_back_at: null, ...extra });

    it('reports pending migrations without calling them problems', () => {
        const r = compareMigrationHistory(folders, [row('001_a', 'aa'), row('002_b', 'bb')]);
        expect(r).toMatchObject({ ok: true, applied: ['001_a', '002_b'], pending: ['003_c'] });
    });
    it('flags edited, failed and unknown migrations', () => {
        const r = compareMigrationHistory(folders, [row('001_a', 'zz'), row('002_b', 'bb', { finished_at: null }), row('009_x', 'xx')]);
        expect(r.ok).toBe(false);
        expect(r.checksumMismatch).toEqual(['001_a']);
        expect(r.failed).toEqual(['002_b']);
        expect(r.unknownApplied).toEqual(['009_x']);
    });
});

describe('selectForDeletion', () => {
    const entry = (base, createdAt, verified = true) => ({ base, createdAt, verified });
    const now = new Date('2026-11-14T12:00:00Z');

    it('keeps the newest manual backups and deletes the rest', () => {
        const entries = Array.from({ length: 12 }, (_, i) => entry(`m${i}`, new Date(Date.UTC(2026, 10, 1 + i)).toISOString()));
        expect(selectForDeletion('manual', entries, now).sort()).toEqual(['m0', 'm1']);
    });
    it('never deletes the only verified backup, and drops older unverified ones', () => {
        const entries = [entry('old-unverified', '2026-11-01T00:00:00Z', false), entry('good', '2026-11-02T00:00:00Z'), entry('new-unverified', '2026-11-03T00:00:00Z', false)];
        expect(selectForDeletion('manual', entries, now)).toEqual(['old-unverified']);
    });
    it('keeps premigration backups for 30 days and at least the newest 3', () => {
        const entries = [entry('p-recent', '2026-11-10T00:00:00Z'), entry('p-recent2', '2026-11-01T00:00:00Z'), entry('p-a', '2026-09-01T00:00:00Z'), entry('p-b', '2026-09-02T00:00:00Z'), entry('p-d', '2026-08-01T00:00:00Z')];
        expect(selectForDeletion('premigration', entries, now).sort()).toEqual(['p-a', 'p-d']);
    });
    it('keeps daily newest, weekly and monthly backups', () => {
        const entries = Array.from({ length: 60 }, (_, i) => entry(`d${i}`, new Date(Date.UTC(2026, 8, 16 + i, 2)).toISOString()));
        const doomed = new Set(selectForDeletion('daily', entries, now));
        for (let i = 46; i < 60; i += 1) expect(doomed.has(`d${i}`)).toBe(false);
        expect(doomed.size).toBeGreaterThan(30);
        expect(doomed.size).toBeLessThan(46);
    });
    it('never prunes cutover backups', () => {
        const entries = Array.from({ length: 20 }, (_, i) => entry(`c${i}`, new Date(Date.UTC(2025, 0, 1 + i)).toISOString()));
        expect(selectForDeletion('cutover', entries, now)).toEqual([]);
    });
});

describe('compareMeasurements', () => {
    const base = () => ({
        tables: [{ table: 'brands', rows: 2, hash: 'h1' }, { table: 'inquiries', rows: 5, hash: 'h2' }],
        totalRows: 7,
        catalog: { columns: ['a'], constraints: ['b'], indexes: ['c'], enums: ['d'], sequences: ['e'] },
        migrations: [{ name: '001', checksum: 'aa' }],
        keyRecords: [{ label: 'brand', found: true, hash: 'k1' }],
    });

    it('passes identical measurements', () => {
        expect(compareMeasurements(base(), base()).pass).toBe(true);
    });
    it('fails on a changed row, a catalog difference or a missing key record', () => {
        const rowChanged = base();
        rowChanged.tables[1].hash = 'other';
        expect(compareMeasurements(base(), rowChanged)).toMatchObject({ pass: false, rows: { tablesMismatched: 1 } });

        const catalogChanged = base();
        catalogChanged.catalog.indexes = ['c', 'extra'];
        expect(compareMeasurements(base(), catalogChanged).pass).toBe(false);

        const keyMissing = base();
        keyMissing.keyRecords[0] = { label: 'brand', found: false, hash: null };
        expect(compareMeasurements(base(), keyMissing).keyRecords.mismatched).toEqual(['brand']);
    });
});

describe('cutover helpers', () => {
    it('rewrites only the database keys of an env file', () => {
        const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-env-')), '.env');
        fs.writeFileSync(file, 'JWT_SECRET="keep"\nDATABASE_URL="postgres://old"\nPORT=3002\n');
        upsertEnv(file, { DATABASE_URL: 'postgresql://new$1', SHADOW_DATABASE_URL: 'postgresql://shadow' });
        expect(fs.readFileSync(file, 'utf8')).toBe('JWT_SECRET="keep"\nDATABASE_URL="postgresql://new$1"\nPORT=3002\nSHADOW_DATABASE_URL="postgresql://shadow"\n');
    });
    it('fingerprints tables by row count and hash', () => {
        expect(tableHashes({ tables: [{ table: 'a', rows: 1, hash: 'x' }] })).toEqual({ a: '1:x' });
    });
});
