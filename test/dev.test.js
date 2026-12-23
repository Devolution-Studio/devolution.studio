const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');

const repoRoot = path.join(__dirname, '..');

async function getFreePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

async function waitForServer(url, child, getLogs, timeoutMs = 15000) {
    let exited = false;
    let exitInfo = null;
    child.once('exit', (code, signal) => {
        exited = true;
        exitInfo = { code, signal };
    });
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (exited || child.exitCode !== null) {
            throw new Error(
                `le processus dev s'est arrêté (${JSON.stringify(exitInfo || { code: child.exitCode })}):\n${getLogs()}`
            );
        }
        try {
            const res = await fetch(url);
            if (res.status === 200) return;
        } catch {
            // serveur pas encore prêt
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error(`délai d'attente dépassé:\n${getLogs()}`);
}

test(
    'npm run dev démarre depuis un clone sans dist',
    { timeout: 30000 },
    async () => {
        const tmpDir = await fs.mkdtemp(
            path.join(os.tmpdir(), 'devolution-dev-test-')
        );
        const port = await getFreePort();
        let child;
        let logs = '';

        try {
            for (const entry of [
                'gulpfile.js',
                'package.json',
                'package-lock.json',
            ]) {
                await fs.cp(path.join(repoRoot, entry), path.join(tmpDir, entry));
            }
            for (const dir of ['src', 'views', 'public']) {
                await fs.cp(
                    path.join(repoRoot, dir),
                    path.join(tmpDir, dir),
                    { recursive: true }
                );
            }
            await fs.symlink(
                path.join(repoRoot, 'node_modules'),
                path.join(tmpDir, 'node_modules'),
                'dir'
            );

            child = spawn('npm', ['run', 'dev'], {
                cwd: tmpDir,
                env: { ...process.env, PORT: String(port), ENV: 'dev' },
                detached: true,
                stdio: ['ignore', 'pipe', 'pipe'],
            });
            child.stdout.on('data', (chunk) => (logs += chunk));
            child.stderr.on('data', (chunk) => (logs += chunk));

            await waitForServer(
                `http://127.0.0.1:${port}/`,
                child,
                () => logs
            );
            assert.match(logs, /Starting 'watch'/);
        } finally {
            if (child && child.pid) {
                try {
                    process.kill(-child.pid, 'SIGTERM');
                } catch {
                    // déjà arrêté
                }
                await new Promise((resolve) => {
                    const timer = setTimeout(resolve, 2000);
                    child.once('exit', () => {
                        clearTimeout(timer);
                        resolve();
                    });
                });
                try {
                    process.kill(-child.pid, 'SIGKILL');
                } catch {
                    // déjà arrêté
                }
            }
            await fs.rm(tmpDir, { recursive: true, force: true });
        }
    }
);
