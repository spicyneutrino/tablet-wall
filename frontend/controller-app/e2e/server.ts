import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

// Keep the OS-assigned socket open from port selection to Uvicorn startup.
const launch = `
import os
import socket
import uvicorn

with socket.socket() as listener:
    listener.bind(("127.0.0.1", 0))
    port = listener.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    os.environ["TABLET_WALL_TABLET_ORIGIN"] = origin
    os.environ["TABLET_WALL_OPERATOR_ORIGIN"] = origin
    print(f"TEST_PORT={port}", flush=True)
    config = uvicorn.Config("main:app", host="127.0.0.1", port=port)
    uvicorn.Server(config).run(sockets=[listener])
`;

export async function startServer(token: string | null = process.env.TABLET_WALL_AUTH_TOKEN ?? null) {
  const directory = await mkdtemp(join(tmpdir(), 'tablet-wall-e2e-'));
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => !key.startsWith('TABLET_WALL_') && !key.startsWith('WALL_')));
  Object.assign(env, {
    TABLET_WALL_DB: join(directory, 'wall.db'),
    TABLET_WALL_ASSET_DIR: join(directory, 'assets'),
    TABLET_WALL_MEDIA_DIR: join(directory, 'media'),
    TABLET_WALL_BACKUP_DIR: join(directory, 'backups'),
    TABLET_WALL_UPLOAD_MODE: 'loopback',
    TABLET_WALL_WIFI_NAME: 'QA',
    ...(token ? { TABLET_WALL_AUTH_TOKEN: token } : {}),
  });
  const child = spawn('uv', ['run', 'python', '-u', '-c', launch], {
    cwd: fileURLToPath(new URL('../../../', import.meta.url)), env,
    detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  let stdout = '';
  let port = 0;
  let spawnError: Error | undefined;
  child.on('error', error => { spawnError = error; });
  child.stdout.on('data', (data: Buffer) => {
    if (port) return;
    stdout = (stdout + data.toString()).slice(-16_000);
    port = Number(/^TEST_PORT=(\d+)\n/m.exec(stdout)?.[1] ?? 0);
  });
  child.stderr.on('data', (data: Buffer) => { logs = (logs + data.toString()).slice(-16_000); });
  const exited = new Promise<void>(resolve => child.once('close', () => resolve()));
  async function stop() {
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      process.kill(-child.pid, 'SIGTERM');
      const stopped = await Promise.race([exited.then(() => true), delay(5_000).then(() => false)]);
      if (!stopped) { process.kill(-child.pid, 'SIGKILL'); await exited; }
    }
    await rm(directory, { recursive: true, force: true });
  }
  try {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(logs);
      if (port) {
        const origin = `http://127.0.0.1:${port}`;
        const response = await fetch(`${origin}/healthz`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(500),
        }).catch(() => null);
        if (response?.status === 200) return { origin, port, directory, stop };
      }
      await delay(100);
    }
    throw new Error(`Test server did not become ready.\n${stdout}\n${logs}`);
  } catch (error) {
    await stop();
    throw error;
  }
}
