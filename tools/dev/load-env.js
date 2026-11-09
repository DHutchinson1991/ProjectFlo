const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const ENV_PATHS = [
    path.join(ROOT, '.env'),
    path.join(ROOT, 'packages', 'backend', '.env'),
    path.join(ROOT, 'packages', 'frontend', '.env.local'),
];

function parseEnvFile(filePath) {
    if (!fs.existsSync(filePath)) return {};
    const values = {};
    for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq === -1) continue;
        const key = line.slice(0, eq).trim();
        let value = line.slice(eq + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }
        values[key] = value;
    }
    return values;
}

function loadEnv({ override = false } = {}) {
    const merged = {};
    for (const filePath of ENV_PATHS) {
        Object.assign(merged, parseEnvFile(filePath));
    }
    for (const [key, value] of Object.entries(merged)) {
        if (override || process.env[key] === undefined) {
            process.env[key] = value;
        }
    }
    return merged;
}

module.exports = { ROOT, ENV_PATHS, parseEnvFile, loadEnv };
