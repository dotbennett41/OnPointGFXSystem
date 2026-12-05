// Starts the bridge on the graphics PC:
//   node apps/bridge/src/main.ts --root dist/site --state bridge-state
// Options: --port 8787  --host 0.0.0.0  --token SECRET  --cert cert.pem --key key.pem
// The token and the TLS files can also come from BRIDGE_TOKEN, BRIDGE_CERT and BRIDGE_KEY.
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { startBridge } from './server.ts';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const host = arg('host') ?? '0.0.0.0';
const port = Number(arg('port') ?? 8787);
const token = arg('token') ?? process.env['BRIDGE_TOKEN'] ?? null;
const certFile = arg('cert') ?? process.env['BRIDGE_CERT'];
const keyFile = arg('key') ?? process.env['BRIDGE_KEY'];
const root = arg('root') ?? null;
const stateDir = path.resolve(arg('state') ?? 'bridge-state');

if (!Number.isInteger(port) || port < 0 || port > 65535)
  throw new Error(`Bad port: ${arg('port')}`);
if (Boolean(certFile) !== Boolean(keyFile))
  throw new Error('Give both --cert and --key, or neither.');

const stamp = () => new Date().toLocaleTimeString();
const bridge = await startBridge({
  port,
  host,
  root: root ? path.resolve(root) : null,
  stateDir,
  token,
  tls:
    certFile && keyFile
      ? { cert: readFileSync(certFile, 'utf8'), key: readFileSync(keyFile, 'utf8') }
      : null,
  log: (message) => console.log(`${stamp()}  ${message}`),
});

const secure = Boolean(certFile);
const http = secure ? 'https' : 'http';
const ws = secure ? 'wss' : 'ws';
const query = token ? `&token=${encodeURIComponent(token)}` : '';
const addresses =
  host === '0.0.0.0' || host === '::'
    ? [
        'localhost',
        ...Object.values(networkInterfaces())
          .flat()
          .filter((i) => i && i.family === 'IPv4' && !i.internal)
          .map((i) => i?.address ?? ''),
      ]
    : [host];

console.log('The Extra Point bridge is running.');
console.log(`  Serving:  ${root ? path.resolve(root) : 'nothing (relay only)'}`);
console.log(`  State:    ${stateDir}`);
for (const address of addresses) {
  console.log(
    `  ${http}://${address}:${bridge.port}/   relay: ${ws}://${address}:${bridge.port}/bridge?role=control${query}`,
  );
}
if (!token && host !== '127.0.0.1' && host !== 'localhost') {
  console.log('  WARNING: no token set and the bridge is open to the whole room network.');
  console.log('           Anyone on it could put a graphic on air. Start with --token SECRET.');
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log('Shutting down.');
    void bridge.close().then(() => process.exit(0));
  });
}
