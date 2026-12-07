import { link, mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

// Published episodes over HTTP, for a build room and a control room that share the bridge but not a
// folder. The bridge keeps the files exactly as sent and never replaces one: a version number is
// written once. It does not read the rundown inside, only enough to list versions, so a new episode
// format needs no change here. The control app checks the file in full when it reads it.
//
//   GET  /episodes         the list, newest first
//   GET  /episodes/<n>     one file
//   PUT  /episodes/<n>     write version n once (409 if it exists)
//
// With a token set, every call needs ?token=…, and a page from another address may call it (CORS).
// With none, only pages the bridge itself served may, so a stranger's website cannot write here.

const MAX_BYTES = 5_000_000;

export interface EpisodeOptions {
  /** The bridge's state folder. Files go in `episodes/` inside it. */
  stateDir: string;
  token: string | null;
  log: (message: string) => void;
}

const fileName = (n: number) => `episode-${String(n).padStart(3, '0')}.json`;
const numberOf = (file: string) => {
  const m = /^episode-(\d{3,})\.json$/.exec(file);
  return m ? Number(m[1]) : null;
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...extra,
  });
  res.end(text);
}

/** What a list needs from a file, read loosely so a newer format still lists. */
function headOf(file: string, text: string) {
  const raw: unknown = JSON.parse(text);
  if (!isObject(raw) || typeof raw['number'] !== 'number') throw new Error('not an episode');
  const rundown = isObject(raw['rundown']) ? raw['rundown'] : {};
  const by = isObject(raw['publishedBy']) ? raw['publishedBy'] : {};
  return {
    number: raw['number'],
    file,
    publishedAt: typeof raw['publishedAt'] === 'string' ? raw['publishedAt'] : '',
    name: typeof rundown['name'] === 'string' ? rundown['name'] : '',
    stamp: isObject(raw['stamp']) ? raw['stamp'] : null,
    machineName: typeof by['name'] === 'string' ? by['name'] : '',
    items: Array.isArray(rundown['items']) ? rundown['items'].length : 0,
  };
}

/** The body as text, or null when it is over the limit. An oversized body is read and dropped, so the sender is not left hanging. */
async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size <= MAX_BYTES) chunks.push(chunk as Buffer);
    else if (size > 20 * MAX_BYTES) {
      req.destroy();
      return null;
    }
  }
  return size > MAX_BYTES ? null : Buffer.concat(chunks).toString('utf8');
}

/** Returns true when the request was for /episodes, whatever the answer. */
export function handlesEpisodes(url: string | undefined): boolean {
  return url !== undefined && /^\/episodes(\/|\?|$)/.test(url);
}

export async function handleEpisodes(
  req: IncomingMessage,
  res: ServerResponse,
  options: EpisodeOptions,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const cors: Record<string, string> = options.token
    ? {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      }
    : {};
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors).end();
    return;
  }
  if (options.token && url.searchParams.get('token') !== options.token) {
    options.log('Refused an episode request with a missing or wrong token.');
    return send(res, 401, { error: 'Wrong or missing token.' }, cors);
  }
  const dir = path.join(options.stateDir, 'episodes');
  const part = url.pathname.slice('/episodes'.length).replace(/^\//, '');

  try {
    if (part === '') {
      if (req.method !== 'GET') return send(res, 405, { error: 'Use GET.' }, cors);
      let names: string[] = [];
      try {
        names = await readdir(dir);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      const episodes: ReturnType<typeof headOf>[] = [];
      const problems: string[] = [];
      for (const name of names) {
        if (numberOf(name) === null) continue;
        try {
          episodes.push(headOf(name, await readFile(path.join(dir, name), 'utf8')));
        } catch (error) {
          problems.push(`${name}: ${(error as Error).message}`);
        }
      }
      episodes.sort((a, b) => b.number - a.number);
      return send(res, 200, { episodes, problems }, cors);
    }

    if (!/^\d{1,6}$/.test(part)) return send(res, 404, { error: 'No such version.' }, cors);
    const number = Number(part);
    if (number < 1) return send(res, 404, { error: 'No such version.' }, cors);
    const file = path.join(dir, fileName(number));

    if (req.method === 'GET') {
      try {
        return send(res, 200, await readFile(file, 'utf8'), cors);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT')
          return send(res, 404, { error: `Version ${number} is not on the bridge.` }, cors);
        throw error;
      }
    }

    if (req.method === 'PUT') {
      const body = await readBody(req);
      if (body === null) return send(res, 413, { error: 'That episode is too large.' }, cors);
      let head: ReturnType<typeof headOf>;
      try {
        head = headOf(fileName(number), body);
      } catch {
        return send(res, 400, { error: 'That is not an episode file.' }, cors);
      }
      if (head.number !== number)
        return send(
          res,
          400,
          { error: `The file says version ${head.number}, not ${number}.` },
          cors,
        );
      await mkdir(dir, { recursive: true });
      // Written whole to a temp name, then linked into place: the link fails if the version exists,
      // and a power cut never leaves half a file under the real name.
      const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(temp, body);
      try {
        await link(temp, file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST')
          return send(res, 409, { error: `Version ${number} already exists.` }, cors);
        throw error;
      } finally {
        await unlink(temp).catch(() => {});
      }
      options.log(`Stored episode version ${number}.`);
      return send(res, 201, { ok: true, number }, cors);
    }
    return send(res, 405, { error: 'Use GET or PUT.' }, cors);
  } catch (error) {
    options.log(`Episode request failed: ${(error as Error).message}`);
    return send(res, 500, { error: 'The bridge could not read or write episodes.' }, cors);
  }
}
