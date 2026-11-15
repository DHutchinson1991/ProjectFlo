const http = require('http');
const net = require('net');

function listen(server) {
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

function close(server) {
    return new Promise((resolve) => server.close(() => resolve()));
}

/** A database port that accepts connections but never answers a new one, like prisma dev while the API is busy. */
async function silentDatabase() {
    const sockets = new Set();
    const server = net.createServer((socket) => {
        sockets.add(socket);
        socket.on('close', () => sockets.delete(socket));
    });
    const port = await listen(server);
    return {
        port,
        stop: async () => {
            for (const socket of sockets) socket.destroy();
            await close(server);
        },
    };
}

/** Answers the Postgres startup packet but nothing else, like prisma dev while queries fail with P1001. */
async function handshakeOnlyDatabase() {
    const server = net.createServer((socket) => {
        socket.once('data', () => socket.write(Buffer.from('R')));
        socket.on('error', () => {});
    });
    const port = await listen(server);
    return { port, stop: () => close(server) };
}

async function fakeApi(status) {
    const server = http.createServer((req, res) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status: status === 200 ? 'ok' : 'down' }));
    });
    const port = await listen(server);
    return { port, stop: () => close(server) };
}

function loadWith(dbPort, apiPort) {
    jest.resetModules();
    process.env.PROJECTFLO_DB_PORT = String(dbPort);
    process.env.PROJECTFLO_API_HEALTH_URL = `http://127.0.0.1:${apiPort}/api/health`;
    return require('./prisma-local');
}

afterAll(() => {
    delete process.env.PROJECTFLO_DB_PORT;
    delete process.env.PROJECTFLO_API_HEALTH_URL;
});

describe('postgresSpeaks', () => {
    it('does not count pglite-socket "Too many connections" as a Postgres reply', async () => {
        const sockets = new Set();
        const server = net.createServer((socket) => {
            sockets.add(socket);
            socket.on('error', () => {});
            socket.end('Too many connections\n');
        });
        const port = await listen(server);
        try {
            expect(await loadWith(port, 1).postgresSpeaks(port)).toBe(false);
        } finally {
            for (const socket of sockets) socket.destroy();
            await close(server);
        }
    });

    it('accepts an authentication request', async () => {
        const db = await handshakeOnlyDatabase();
        try {
            expect(await loadWith(db.port, 1).postgresSpeaks(db.port)).toBe(true);
        } finally {
            await db.stop();
        }
    });
});

describe('isHealthy', () => {
    jest.setTimeout(20000);

    it('keeps a busy database whose fresh probe goes unanswered while the API still runs SQL', async () => {
        const db = await silentDatabase();
        const api = await fakeApi(200);
        try {
            expect(await loadWith(db.port, api.port).isHealthy()).toBe(true);
        } finally {
            await api.stop();
            await db.stop();
        }
    });

    it('reports unhealthy when neither the probe nor the API gets SQL through', async () => {
        const db = await silentDatabase();
        const api = await fakeApi(503);
        try {
            expect(await loadWith(db.port, api.port).isHealthy()).toBe(false);
        } finally {
            await api.stop();
            await db.stop();
        }
    });

    it('reports unhealthy when the handshake answers but the API cannot run SQL', async () => {
        const db = await handshakeOnlyDatabase();
        const api = await fakeApi(503);
        try {
            expect(await loadWith(db.port, api.port).isHealthy()).toBe(false);
        } finally {
            await api.stop();
            await db.stop();
        }
    });

    it('falls back to the handshake when no API is running', async () => {
        const db = await handshakeOnlyDatabase();
        const api = await fakeApi(200);
        const apiPort = api.port;
        await api.stop();
        try {
            expect(await loadWith(db.port, apiPort).isHealthy()).toBe(true);
        } finally {
            await db.stop();
        }
    });

    it('reports unhealthy when the database port is closed, whatever the API says', async () => {
        const db = await silentDatabase();
        const closedPort = db.port;
        await db.stop();
        const api = await fakeApi(200);
        try {
            expect(await loadWith(closedPort, api.port).isHealthy()).toBe(false);
        } finally {
            await api.stop();
        }
    });
});
