/// <reference lib="webworker" />
import { createWorker } from './worker.ts';

// Injected by scripts/build-site.ts after the app is built.
declare const __PRECACHE__: string[];
declare const __VERSION__: string;

const sw = self as unknown as ServiceWorkerGlobalScope;
const worker = createWorker({
  caches: sw.caches,
  fetch: sw.fetch.bind(sw),
  scope: sw.registration.scope,
  precache: __PRECACHE__,
  version: __VERSION__,
});

sw.addEventListener('install', (event) => event.waitUntil(worker.install()));
sw.addEventListener('activate', (event) =>
  // Claim, so the very first visit is controlled and works offline without a second load.
  event.waitUntil(worker.activate().then(() => sw.clients.claim())),
);
sw.addEventListener('fetch', (event) => {
  const response = worker.handleFetch(event.request);
  if (response) event.respondWith(response);
});
sw.addEventListener('message', (event) => {
  const data = event.data as { type?: string; urls?: unknown } | null;
  if (data?.type === 'warm' && Array.isArray(data.urls)) {
    event.waitUntil(worker.warm(data.urls.filter((u): u is string => typeof u === 'string')));
  }
});
