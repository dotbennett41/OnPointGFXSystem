import { execFile, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RunStatus } from '@extra-point/schema';
import { runUrlFromEnv, shouldEmail, summarize } from './summary.ts';

const status = (over: Partial<RunStatus> = {}) =>
  RunStatus.parse({
    ranAt: '2026-12-05T15:00:00.000Z',
    ok: true,
    week: '2026-W49',
    errors: 0,
    warnings: 2,
    message: 'Published 2026-W49',
    ...over,
  });

describe('the summary email text', () => {
  it('links to the run, so the reader can open the log', () => {
    const url = runUrlFromEnv({
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_RUN_ID: '123',
    });
    expect(url).toBe('https://github.com/owner/repo/actions/runs/123');
    expect(summarize(status(), null, url)).toContain(
      'Run: https://github.com/owner/repo/actions/runs/123',
    );
    expect(summarize(status(), null)).not.toContain('Run:');
    expect(runUrlFromEnv({})).toBeNull();
  });

  it('emails when something needs a person, or every run when MAIL_ALWAYS is true', () => {
    expect(shouldEmail(status(), {})).toBe(false);
    expect(shouldEmail(status({ errors: 1 }), {})).toBe(true);
    expect(shouldEmail(status({ ok: false }), {})).toBe(true);
    expect(shouldEmail(status(), { MAIL_ALWAYS: 'true' })).toBe(true);
    expect(shouldEmail(status(), { MAIL_ALWAYS: 'false' })).toBe(false);
  });
});

// The real .github/scripts/send-mail.sh, talking to a small SMTP server of our own over TLS
// with a throwaway certificate. It proves the email path works before any secret is set.
const tools = (() => {
  try {
    execFileSync('openssl', ['version'], { stdio: 'ignore' });
    execFileSync('curl', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
if (!tools) console.warn('mail.test.ts: openssl or curl is missing, so the send tests are skipped');

interface Received {
  auth: string[];
  from: string;
  to: string[];
  data: string;
}

describe.skipIf(!tools)('send-mail.sh', () => {
  let dir: string;
  let cert: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'mail-'));
    cert = path.join(dir, 'cert.pem');
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '2',
        '-keyout',
        path.join(dir, 'key.pem'),
        '-out',
        cert,
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=DNS:localhost,IP:127.0.0.1',
      ],
      { stdio: 'ignore' },
    );
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // A minimal SMTP server: greets, accepts AUTH PLAIN or LOGIN, takes one message.
  async function smtpServer(accept: (user: string, pass: string) => boolean) {
    const received: Received = { auth: [], from: '', to: [], data: '' };
    const server = tls.createServer(
      { key: await readFile(path.join(dir, 'key.pem')), cert: await readFile(cert) },
      (socket) => {
        let buffer = '';
        let mode: 'commands' | 'data' | 'login-user' | 'login-pass' | 'plain' = 'commands';
        let loginUser = '';
        const say = (line: string) => socket.write(`${line}\r\n`);
        const finishAuth = (user: string, pass: string) => {
          received.auth = [user, pass];
          if (accept(user, pass)) say('235 2.7.0 Authentication successful');
          else say('535 5.7.8 Authentication failed');
        };
        say('220 localhost ESMTP test');
        socket.on('data', (chunk) => {
          buffer += chunk.toString('utf8');
          for (;;) {
            if (mode === 'data') {
              const end = buffer.indexOf('\r\n.\r\n');
              if (end < 0) return;
              received.data = buffer.slice(0, end);
              buffer = buffer.slice(end + 5);
              mode = 'commands';
              say('250 2.0.0 queued');
              continue;
            }
            const eol = buffer.indexOf('\r\n');
            if (eol < 0) return;
            const line = buffer.slice(0, eol);
            buffer = buffer.slice(eol + 2);
            const b64 = (s: string) => Buffer.from(s, 'base64').toString('utf8');
            if (mode === 'login-user') {
              loginUser = b64(line);
              mode = 'login-pass';
              say(`334 ${Buffer.from('Password:').toString('base64')}`);
            } else if (mode === 'login-pass') {
              mode = 'commands';
              finishAuth(loginUser, b64(line));
            } else if (mode === 'plain') {
              mode = 'commands';
              const [, user = '', pass = ''] = b64(line).split('\0');
              finishAuth(user, pass);
            } else if (/^EHLO|^HELO/i.test(line)) {
              socket.write('250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
            } else if (/^AUTH PLAIN/i.test(line)) {
              const inline = line.slice('AUTH PLAIN'.length).trim();
              if (inline) {
                const [, user = '', pass = ''] = b64(inline).split('\0');
                finishAuth(user, pass);
              } else {
                mode = 'plain';
                say('334 ');
              }
            } else if (/^AUTH LOGIN/i.test(line)) {
              mode = 'login-user';
              say(`334 ${Buffer.from('Username:').toString('base64')}`);
            } else if (/^MAIL FROM:/i.test(line)) {
              received.from = /<([^>]*)>/.exec(line)?.[1] ?? '';
              say('250 2.1.0 ok');
            } else if (/^RCPT TO:/i.test(line)) {
              received.to.push(/<([^>]*)>/.exec(line)?.[1] ?? '');
              say('250 2.1.5 ok');
            } else if (/^DATA/i.test(line)) {
              mode = 'data';
              say('354 go ahead');
            } else if (/^QUIT/i.test(line)) {
              say('221 bye');
              socket.end();
            } else say('250 ok');
          }
        });
        socket.on('error', () => {});
      },
    );
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    return { received, port, close: () => new Promise<void>((r) => server.close(() => r())) };
  }

  const script = path.resolve('.github/scripts/send-mail.sh');
  const send = (env: Record<string, string>) =>
    new Promise<{ code: number; out: string }>((resolve) => {
      execFile(
        'bash',
        [script],
        { env: { PATH: process.env['PATH'] ?? '', ...env }, timeout: 30_000 },
        (error, stdout, stderr) =>
          resolve({
            code: error ? ((error as { code?: number }).code ?? 1) : 0,
            out: stdout + stderr,
          }),
      );
    });

  it('sends the summary to every address, with the subject, and logs in', async () => {
    const summary = path.join(dir, 'summary.txt');
    await writeFile(
      summary,
      summarize(status({ errors: 1 }), null, 'https://github.com/owner/repo/actions/runs/9'),
    );
    const server = await smtpServer((user, pass) => user === 'mailer' && pass === 's3cret');
    try {
      const result = await send({
        SUMMARY_FILE: summary,
        SMTP_HOST: 'localhost',
        SMTP_URL: `smtps://localhost:${server.port}`,
        SMTP_CURL_OPTS: `--cacert ${cert}`,
        SMTP_USER: 'mailer',
        SMTP_PASSWORD: 's3cret',
        MAIL_FROM: 'extra-point@example.org',
        MAIL_TO: 'producer@example.org, student.lead@example.org',
        SUBJECT: 'Weekly pull needs a look',
      });
      expect(result.out).toContain('Email sent.');
      expect(result.code).toBe(0);
      expect(server.received.auth).toEqual(['mailer', 's3cret']);
      expect(server.received.from).toBe('extra-point@example.org');
      expect(server.received.to).toEqual(['producer@example.org', 'student.lead@example.org']);
      expect(server.received.data).toContain('Subject: Weekly pull needs a look');
      expect(server.received.data).toContain('The Extra Point weekly pull: finished');
      expect(server.received.data).toContain('Run: https://github.com/owner/repo/actions/runs/9');
    } finally {
      await server.close();
    }
  });

  it('fails loudly, and names the secrets to check, when the login is refused', async () => {
    const summary = path.join(dir, 'summary2.txt');
    await writeFile(summary, 'body');
    const server = await smtpServer(() => false);
    try {
      const result = await send({
        SUMMARY_FILE: summary,
        SMTP_HOST: 'localhost',
        SMTP_URL: `smtps://localhost:${server.port}`,
        SMTP_CURL_OPTS: `--cacert ${cert}`,
        SMTP_USER: 'mailer',
        SMTP_PASSWORD: 'wrong',
        MAIL_FROM: 'extra-point@example.org',
        MAIL_TO: 'producer@example.org',
      });
      expect(result.code).not.toBe(0);
      expect(result.out).toContain('The email could not be sent');
      expect(result.out).toContain('SMTP_PASSWORD');
    } finally {
      await server.close();
    }
  });

  it('skips quietly, and does not fail, when no email is set up', async () => {
    const result = await send({ SUMMARY_FILE: path.join(dir, 'summary.txt') });
    expect(result.code).toBe(0);
    expect(result.out).toContain('Email is not set up');
  });
});
