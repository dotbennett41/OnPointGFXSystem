import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import {
  createServer as createHttpServer,
  type IncomingMessage,
  type RequestListener,
  type Server,
} from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { Duplex } from 'node:stream';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  PROTOCOL_VERSION,
  applyMessage,
  decode,
  emptyState,
  encode,
  isStateChange,
  randomId,
  StateReply,
  type ProgramState,
  type Role,
} from '@extra-point/messaging';
import { handleEpisodes, handlesEpisodes } from './episodes.ts';
import { serveStatic } from './static.ts';

export interface BridgeOptions {
  /** 0 picks a free port, for tests. */
  port: number;
  host: string;
  /** Folder of built app, theme and data to serve. Null serves nothing but the relay. */
  root: string | null;
  /** Where the program state is kept, so a restart remembers what was on air. */
  stateDir: string;
  /** If set, clients must pass ?token=... Recommended whenever the host is not 127.0.0.1. */
  token?: string | null;
  /** If set, serves https and wss. Needed when the control page is opened from another PC. */
  tls?: { cert: string; key: string } | null;
  pingIntervalMs?: number;
  log?: (message: string) => void;
}

export interface Bridge {
  readonly port: number;
  clients(): { control: number; output: number };
  state(): ProgramState;
  close(): Promise<void>;
}

interface Client {
  socket: WebSocket;
  role: Exclude<Role, 'bridge'>;
  alive: boolean;
}

const MAX_MESSAGE_BYTES = 1_000_000;

/**
 * The local bridge, run on the graphics PC. It does four small jobs:
 *   1. serves the app, theme and data from a folder, so nothing needs the internet
 *   2. relays every message from one client to all the others, never back to the sender
 *   3. remembers what is on air, and answers an output that asks after a reload
 *   4. writes that program state to disk, so a restart of the bridge remembers it too
 *   5. keeps published episodes (see episodes.ts), a second way to move a rundown between rooms
 * It never edits a message. It trusts the role in the URL only to the extent of checking that a
 * client does not claim to be someone else inside its messages.
 */
export async function startBridge(options: BridgeOptions): Promise<Bridge> {
  const log = options.log ?? (() => {});
  const stateFile = path.join(options.stateDir, 'program.json');
  await mkdir(options.stateDir, { recursive: true });

  let state: ProgramState = emptyState();
  try {
    const saved = JSON.parse(await readFile(stateFile, 'utf8')) as {
      seq: unknown;
      layers: unknown;
    };
    const parsed = StateReply.safeParse({ type: 'state-reply', ...saved });
    if (parsed.success) {
      state = { seq: parsed.data.seq, layers: parsed.data.layers };
      log(`Restored program state (seq ${state.seq}).`);
    } else {
      log('Saved program state was not valid. Starting with nothing on air.');
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') log('Could not read saved state.');
  }

  // Writes are queued and coalesced, and go through a temp file so a power cut never leaves
  // half a file.
  let writing: Promise<void> = Promise.resolve();
  let dirty = false;
  const persist = () => {
    dirty = true;
    writing = writing.then(async () => {
      if (!dirty) return;
      dirty = false;
      const temp = `${stateFile}.tmp`;
      try {
        await writeFile(temp, JSON.stringify(state));
        await rename(temp, stateFile);
      } catch (error) {
        log(`Could not save program state: ${(error as Error).message}`);
      }
    });
  };

  const clients = new Set<Client>();
  const count = (role: Client['role']) => [...clients].filter((c) => c.role === role).length;

  const handler: RequestListener = (req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          clients: { control: count('control'), output: count('output') },
          seq: state.seq,
        }),
      );
      return;
    }
    if (handlesEpisodes(req.url)) {
      void handleEpisodes(req, res, {
        stateDir: options.stateDir,
        token: options.token ?? null,
        log,
      });
      return;
    }
    if (!options.root) {
      res.writeHead(404).end();
      return;
    }
    void serveStatic(options.root, req, res);
  };
  const server: Server = options.tls
    ? (createHttpsServer(
        { cert: options.tls.cert, key: options.tls.key },
        handler,
      ) as unknown as Server)
    : createHttpServer(handler);

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const role = url.searchParams.get('role');
    const refuse = (status: string) => {
      socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    if (url.pathname !== '/bridge') return refuse('404 Not Found');
    if (options.token && url.searchParams.get('token') !== options.token) {
      log('Refused a connection with a missing or wrong token.');
      return refuse('401 Unauthorized');
    }
    if (role !== 'control' && role !== 'output') return refuse('400 Bad Request');
    wss.handleUpgrade(req, socket, head, (ws) => join(ws, role));
  });

  function join(socket: WebSocket, role: Client['role']): void {
    const client: Client = { socket, role, alive: true };
    clients.add(client);
    log(`${role} connected (${count('control')} control, ${count('output')} output).`);
    socket.on('pong', () => (client.alive = true));
    socket.on('close', () => {
      clients.delete(client);
      log(`${role} disconnected.`);
    });
    socket.on('error', () => socket.terminate());
    socket.on('message', (data, isBinary) => {
      if (isBinary) return;
      receive(client, data.toString());
    });
  }

  function receive(from: Client, text: string): void {
    const envelope = decode(text);
    // Drop anything malformed, and anything claiming a role other than the connection's own.
    if (!envelope || envelope.role !== from.role) {
      log(`Dropped an invalid message from ${from.role}.`);
      return;
    }
    const { msg } = envelope;
    // Only the control app decides what is on air.
    if (from.role === 'control' && (isStateChange(msg) || msg.type === 'state-reply')) {
      const next = applyMessage(state, msg);
      if (next !== state) {
        state = next;
        persist();
      }
    }
    if (msg.type === 'state-request' && from.socket.readyState === WebSocket.OPEN) {
      // Answer at once from what the bridge remembers, so a reload works with no control app open.
      from.socket.send(
        encode({
          v: PROTOCOL_VERSION,
          id: randomId(),
          role: 'bridge',
          sentAt: Date.now(),
          msg: { type: 'state-reply', seq: state.seq, layers: state.layers },
        }),
      );
    }
    for (const other of clients) {
      if (other !== from && other.socket.readyState === WebSocket.OPEN) other.socket.send(text);
    }
  }

  // Drop connections that stopped answering, such as a PC that lost power.
  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        client.socket.terminate();
        continue;
      }
      client.alive = false;
      client.socket.ping();
    }
  }, options.pingIntervalMs ?? 15_000);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, options.host, resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port;

  return {
    port,
    clients: () => ({ control: count('control'), output: count('output') }),
    state: () => state,
    async close() {
      clearInterval(heartbeat);
      for (const client of clients) client.socket.terminate();
      wss.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      await writing;
    },
  };
}
