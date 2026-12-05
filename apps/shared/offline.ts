// Registers the service worker so the app opens with no internet after one visit. A page opened
// over plain http from another PC is not a secure context and has no service worker. The bridge
// README explains the options.

/** Where the worker lives, relative to a page one folder below the site root. */
const WORKER_URL = '../sw.js';

export async function registerOffline(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  // The dev server has no built worker.
  if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) return null;
  try {
    return await navigator.serviceWorker.register(new URL(WORKER_URL, location.href).href);
  } catch (error) {
    console.warn('Offline support is not available:', error);
    return null;
  }
}

/** Ask the worker to keep these data files for offline use. Does nothing without a worker. */
export async function warmCache(urls: readonly string[]): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    registration.active?.postMessage({ type: 'warm', urls: [...urls] });
  } catch {
    // No worker, so nothing to warm.
  }
}
