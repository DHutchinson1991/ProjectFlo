const { belongsToRepo, isAppServer, parseNetstatListeners, redact } = require('./dev-session');
const { ROOT } = require('./load-env');

describe('parseNetstatListeners', () => {
    it('collects every pid listening on a port, IPv4 and IPv6', () => {
        const text = [
            '  Proto  Local Address          Foreign Address        State           PID',
            '  TCP    0.0.0.0:3001           0.0.0.0:0              LISTENING       30668',
            '  TCP    [::]:3002              [::]:0                 LISTENING       34368',
            '  TCP    [::]:3002              [::]:0                 LISTENING       29048',
            '  TCP    [::1]:3002             [::1]:53100            ESTABLISHED     34368',
            '  TCP    127.0.0.1:51214        0.0.0.0:0              LISTENING       35764',
        ].join('\r\n');
        const byPort = parseNetstatListeners(text);
        expect([...byPort.get(3002)].sort()).toEqual([29048, 34368]);
        expect([...byPort.get(3001)]).toEqual([30668]);
        expect(byPort.get(53100)).toBeUndefined();
    });
});

describe('isAppServer', () => {
    const repo = ROOT;
    it('matches the Nest watcher, backend main, Next dev and the pnpm dev tree', () => {
        expect(isAppServer(`node "${repo}\\node_modules\\.pnpm\\@nestjs+cli@11\\node_modules\\@nestjs\\cli\\bin\\nest.js" start --watch`)).toBe(true);
        expect(isAppServer(`node --enable-source-maps ${repo}\\packages\\backend\\dist\\main`)).toBe(true);
        expect(isAppServer(`node "${repo}\\packages\\frontend\\node_modules\\.bin\\..\\next\\dist\\bin\\next" dev -p 3001`)).toBe(true);
        expect(isAppServer(`node "${repo}\\node_modules\\.bin\\..\\concurrently\\dist\\bin\\concurrently.js" -n db,backend "pnpm run db:watch"`)).toBe(true);
        expect(isAppServer('node tools/dev-log.js')).toBe(true);
        expect(isAppServer('"C:\\Program Files\\nodejs\\node.exe" tools/dev/keep-db.js --watch ')).toBe(true);
    });

    it('never matches the database supervisor or prisma dev', () => {
        expect(isAppServer(`"C:\\Program Files\\nodejs\\node.exe" ${repo}\\tools\\dev\\keep-db.js`)).toBe(false);
        expect(isAppServer(`"C:\\Program Files\\nodejs\\node.exe" ${repo}\\tools\\dev\\keep-db.js `)).toBe(false);
        expect(isAppServer('node tools/dev/keep-db.js --daemon')).toBe(false);
        expect(isAppServer(`node "${repo}\\node_modules\\.pnpm\\prisma@6.9.0\\node_modules\\prisma\\build\\index.js" "dev" "--name" "projectflo"`)).toBe(false);
    });
});

describe('belongsToRepo', () => {
    it('only claims processes started from this checkout', () => {
        expect(belongsToRepo(`node ${ROOT}\\packages\\backend\\dist\\main`)).toBe(true);
        expect(belongsToRepo('node C:\\other\\app\\dist\\main')).toBe(false);
    });
});

describe('redact', () => {
    it('hides connection strings and secrets in command lines', () => {
        const text = redact('node x DATABASE_URL=postgres://postgres:pw@127.0.0.1:51214/projectflo JWT_SECRET=abc');
        expect(text).not.toContain('pw@');
        expect(text).not.toContain('abc');
    });
});
