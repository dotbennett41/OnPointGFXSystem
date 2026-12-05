import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket as WsClient } from 'ws';
import {
  PROTOCOL_VERSION,
  WebSocketTransport,
  createControlLink,
  createOutputLink,
  encode,
  randomId,
  type Graphic,
  type Message,
  type OutputHandlers,
  type Role,
} from '@extra-point/messaging';
import { startBridge, type Bridge, type BridgeOptions } from './server.ts';

const graphic = (id: string): Graphic => ({ id, template: 'final-score', data: { id } });

let dir: string;
let stateDir: string;
let root: string;
const bridges: Bridge[] = [];
const closers: (() => void)[] = [];

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'bridge-'));
  stateDir = path.join(dir, 'state');
  root = path.join(dir, 'site');
  await mkdir(path.join(root, 'themes'), { recursive: true });
  await writeFile(path.join(root, 'index.html'), '<h1>app</h1>');
  await writeFile(path.join(root, 'themes', 'theme.css'), ':root{}');
  await writeFile(path.join(dir, 'secret.txt'), 'outside the site');
});
afterEach(async () => {
  for (const close of closers.splice(0)) close();
  for (const bridge of bridges.splice(0)) await bridge.close();
  await rm(dir, { recursive: true, force: true });
});

const start = async (overrides: Partial<BridgeOptions> = {}) => {
  const bridge = await startBridge({ port: 0, host: '127.0.0.1', root, stateDir, ...overrides });
  bridges.push(bridge);
  return bridge;
};

const waitFor = async (check: () => boolean, what: string, ms = 3000) => {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

const url = (bridge: Bridge, role: Role, extra = '') =>
  `ws://127.0.0.1:${bridge.port}/bridge?role=${role}${extra}`;

function recorder() {
  const calls: string[] = [];
  const handlers: OutputHandlers = {
    take: (layer, g, o) => calls.push(`take ${layer} ${g.id} ${o.animate ? 'anim' : 'static'}`),
    update: (layer, id) => calls.push(`update ${layer} ${id}`),
    clear: (layer) => calls.push(`clear ${layer}`),
    panic: () => calls.push('panic'),
  };
  return { calls, handlers };
}

const connectControl = (bridge: Bridge, extra = '') => {
  const transport = new WebSocketTransport(url(bridge, 'control', extra), {
    minBackoffMs: 20,
    maxBackoffMs: 50,
  });
  const link = createControlLink({ transport });
  closers.push(() => link.dispose());
  return link;
};
const connectOutput = (bridge: Bridge, extra = '') => {
  const rec = recorder();
  const transport = new WebSocketTransport(url(bridge, 'output', extra), {
    minBackoffMs: 20,
    maxBackoffMs: 50,
  });
  const link = createOutputLink({ transport, handlers: rec.handlers, retryMs: 100 });
  closers.push(() => link.dispose());
  return { ...rec, link };
};

describe('relay', () => {
  it('takes a graphic from the control app to the output over a real socket', async () => {
    const bridge = await start();
    const control = connectControl(bridge);
    const output = connectOutput(bridge);
    await waitFor(() => output.link.synced, 'the output to sync');
    control.take('full', graphic('final'));
    control.update('full', 'final', { id: 'final', n: 2 });
    control.clear('full');
    await waitFor(() => output.calls.length === 3, 'three plays');
    expect(output.calls).toEqual(['take full final anim', 'update full final', 'clear full']);
  });

  it('sends the output log back to the control app', async () => {
    const bridge = await start();
    const control = connectControl(bridge);
    const logs: string[] = [];
    control.onLog((level, message) => logs.push(`${level}: ${message}`));
    const rec = recorder();
    const transport = new WebSocketTransport(url(bridge, 'output'), { minBackoffMs: 20 });
    const link = createOutputLink({
      transport,
      handlers: {
        ...rec.handlers,
        take: () => {
          throw new Error('boom');
        },
      },
    });
    closers.push(() => link.dispose());
    await waitFor(() => link.synced, 'sync');
    control.take('full', graphic('g'));
    await waitFor(() => logs.length === 1, 'a log');
    expect(logs[0]).toBe('error: take full failed: boom');
  });
});

describe('recovery', () => {
  it('redraws the program on an output that loads late, with no animation', async () => {
    const bridge = await start();
    const control = connectControl(bridge);
    await waitFor(() => bridge.clients().control === 1, 'control');
    control.take('full', graphic('final'));
    control.take('bug', graphic('bug'));
    await settle();
    const output = connectOutput(bridge);
    await waitFor(() => output.link.synced, 'sync');
    expect(output.calls).toEqual(['take full final static', 'take bug bug static']);
  });

  it('still answers an output when no control app is open', async () => {
    const bridge = await start();
    const control = connectControl(bridge);
    await waitFor(() => bridge.clients().control === 1, 'control');
    control.take('full', graphic('final'));
    await settle();
    control.dispose();
    await waitFor(() => bridge.clients().control === 0, 'control to leave');
    const output = connectOutput(bridge);
    await waitFor(() => output.link.synced, 'sync');
    expect(output.calls).toEqual(['take full final static']);
  });

  it('remembers the program across a bridge restart, and a reloaded control app picks it up', async () => {
    const first = await start();
    const control = connectControl(first);
    await waitFor(() => first.clients().control === 1, 'control');
    control.take('full', graphic('final'));
    await settle();
    const savedSeq = first.state().seq;
    control.dispose();
    await first.close();
    bridges.splice(bridges.indexOf(first), 1);
    expect(
      JSON.parse(await readFile(path.join(stateDir, 'program.json'), 'utf8')).layers.full.id,
    ).toBe('final');

    const second = await start();
    expect(second.state().layers.full?.id).toBe('final');
    const reloaded = connectControl(second);
    await waitFor(
      () => reloaded.state().layers.full?.id === 'final',
      'the control app to learn the program',
    );
    const output = connectOutput(second);
    await waitFor(() => output.link.synced, 'sync');
    expect(output.calls).toEqual(['take full final static']);
    reloaded.clear('full');
    await settle();
    expect(second.state().seq).toBeGreaterThan(savedSeq);
  });

  it('starts empty, without crashing, when the saved state is damaged', async () => {
    await mkdir(stateDir, { recursive: true });
    await writeFile(path.join(stateDir, 'program.json'), '{"seq": "x"');
    const bridge = await start();
    expect(bridge.state().layers.full).toBeNull();
    await writeFile(path.join(stateDir, 'program.json'), '{"seq": 5, "layers": {"bug": 7}}');
    const another = await start();
    expect(another.state().seq).toBe(0);
  });
});

describe('what the bridge refuses', () => {
  const open = (bridge: Bridge, role: Role) =>
    new Promise<WsClient>((resolve, reject) => {
      const socket = new WsClient(url(bridge, role));
      socket.once('open', () => resolve(socket));
      socket.once('error', reject);
      closers.push(() => socket.terminate());
    });
  const envelope = (role: Role, msg: Message) =>
    encode({ v: PROTOCOL_VERSION, id: randomId(), role, sentAt: Date.now(), msg });

  it('drops garbage and keeps the connection', async () => {
    const bridge = await start();
    const control = await open(bridge, 'control');
    const output = await open(bridge, 'output');
    const got: string[] = [];
    output.on('message', (d) => got.push(d.toString()));
    control.send('garbage');
    control.send('{"v":1}');
    control.send(envelope('control', { type: 'panic', seq: 3 }));
    await waitFor(() => got.length === 1, 'the one valid message');
    expect(JSON.parse(got[0] as string).msg.type).toBe('panic');
    expect(control.readyState).toBe(WsClient.OPEN);
  });

  it('does not let an output act as the control app', async () => {
    const bridge = await start();
    const output = await open(bridge, 'output');
    const control = await open(bridge, 'control');
    const got: string[] = [];
    control.on('message', (d) => got.push(d.toString()));
    output.send(
      envelope('control', {
        type: 'take',
        layer: 'full',
        graphic: graphic('evil'),
        seq: 9,
        at: null,
      }),
    );
    await settle();
    expect(got).toEqual([]);
    expect(bridge.state().layers.full).toBeNull();
  });

  it('does not let an output change what is on air with its own role either', async () => {
    const bridge = await start();
    const output = await open(bridge, 'output');
    output.send(
      envelope('output', { type: 'take', layer: 'full', graphic: graphic('x'), seq: 9, at: null }),
    );
    await settle();
    expect(bridge.state().layers.full).toBeNull();
  });

  it('refuses a missing token, a wrong token, an unknown role and an unknown path', async () => {
    const bridge = await start({ token: 'secret' });
    const tries = [
      url(bridge, 'control'),
      url(bridge, 'control', '&token=wrong'),
      `ws://127.0.0.1:${bridge.port}/bridge?role=admin&token=secret`,
      `ws://127.0.0.1:${bridge.port}/other?role=control&token=secret`,
    ];
    for (const target of tries) {
      const outcome = await new Promise<string>((resolve) => {
        const socket = new WsClient(target);
        socket.once('open', () => resolve('open'));
        socket.once('error', () => resolve('refused'));
        closers.push(() => socket.terminate());
      });
      expect(outcome, target).toBe('refused');
    }
    const good = new WsClient(url(bridge, 'control', '&token=secret'));
    closers.push(() => good.terminate());
    await new Promise((resolve, reject) => {
      good.once('open', resolve);
      good.once('error', reject);
    });
  });

  it('closes a client that stops answering pings', async () => {
    const bridge = await start({ pingIntervalMs: 50 });
    const socket = new WsClient(url(bridge, 'output'), { autoPong: false });
    closers.push(() => socket.terminate());
    await new Promise((resolve) => socket.once('open', resolve));
    expect(bridge.clients().output).toBe(1);
    await waitFor(() => bridge.clients().output === 0, 'the dead client to be dropped');
  });

  it('refuses a message that is too large', async () => {
    const bridge = await start();
    const socket = await open(bridge, 'control');
    const closed = new Promise<number>((resolve) => socket.once('close', resolve));
    socket.send('x'.repeat(1_100_000));
    expect(await closed).toBe(1009);
  });
});

// A plain http request, so ".." reaches the server unchanged. fetch would tidy it away.
const rawGet = (bridge: Bridge, rawPath: string, method = 'GET') =>
  new Promise<{ status: number; body: string; type: string | undefined }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: bridge.port, path: rawPath, method }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, body, type: res.headers['content-type'] }),
      );
    });
    req.on('error', reject);
    req.end();
  });

describe('serving the app', () => {
  it('serves files, the index, and a health report', async () => {
    const bridge = await start();
    expect((await rawGet(bridge, '/')).body).toBe('<h1>app</h1>');
    const css = await rawGet(bridge, '/themes/theme.css');
    expect(css.body).toBe(':root{}');
    expect(css.type).toContain('text/css');
    expect((await rawGet(bridge, '/nope.html')).status).toBe(404);
    expect((await rawGet(bridge, '/', 'HEAD')).body).toBe('');
    expect((await rawGet(bridge, '/', 'POST')).status).toBe(405);
    const health = JSON.parse((await rawGet(bridge, '/health')).body);
    expect(health).toMatchObject({ ok: true, clients: { control: 0, output: 0 } });
  });

  it('never serves a file outside the folder', async () => {
    const bridge = await start();
    for (const bad of [
      '/../secret.txt',
      '/%2e%2e/secret.txt',
      '/themes/../../secret.txt',
      '/%00',
      '/%zz',
    ]) {
      const result = await rawGet(bridge, bad);
      expect(result.body, bad).not.toContain('outside the site');
      expect([400, 403, 404], bad).toContain(result.status);
    }
  });

  it('refuses an encoded slash that would climb out, with 403 from the folder guard', async () => {
    const bridge = await start();
    for (const bad of [
      '/..%2fsecret.txt',
      '/themes/..%2f..%2fsecret.txt',
      '/%2e%2e%2fsecret.txt',
    ]) {
      const result = await rawGet(bridge, bad);
      expect(result.status, bad).toBe(403);
      expect(result.body, bad).not.toContain('outside the site');
    }
  });

  it('refuses a symlink inside the folder that points outside it', async () => {
    await symlink(path.join(dir, 'secret.txt'), path.join(root, 'link.txt'));
    const bridge = await start();
    const result = await rawGet(bridge, '/link.txt');
    expect(result.status).toBe(403);
    expect(result.body).not.toContain('outside the site');
  });

  it('serves nothing but the relay when no folder is given', async () => {
    const bridge = await start({ root: null });
    expect((await rawGet(bridge, '/')).status).toBe(404);
    expect((await rawGet(bridge, '/health')).status).toBe(200);
  });
});

describe('https', () => {
  let hasOpenssl = true;
  try {
    execFileSync('openssl', ['version'], { stdio: 'ignore' });
  } catch {
    hasOpenssl = false;
  }

  it.runIf(hasOpenssl)('serves https and wss from a self-signed certificate', async () => {
    const cert = path.join(dir, 'cert.pem');
    const key = path.join(dir, 'key.pem');
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-keyout',
        key,
        '-out',
        cert,
      ],
      { stdio: 'ignore' },
    );
    const bridge = await start({
      tls: { cert: await readFile(cert, 'utf8'), key: await readFile(key, 'utf8') },
    });
    const socket = new WsClient(`wss://127.0.0.1:${bridge.port}/bridge?role=output`, {
      rejectUnauthorized: false,
    });
    closers.push(() => socket.terminate());
    await new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    expect(bridge.clients().output).toBe(1);
  });
});
