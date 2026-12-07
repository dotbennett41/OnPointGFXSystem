import { connectFromParams, createControlLink } from '@extra-point/messaging';
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { registerOffline, warmCache } from '../../shared/offline.ts';
import { createController } from './controller.ts';
import { DataError, loadData, logoUrls, type LoadedData } from './data.ts';
import { loadReports, type ReviewReports } from './review/reports.ts';
import { Shell, type ShellProps } from './screens/shell.tsx';
import {
  connectState,
  machineInfo,
  memoryBackend,
  openStore,
  type ConnectDeps,
  type Connected,
} from './state/index.ts';
import { SPORT_LABEL } from './games.ts';
import './control.css';

// The control page. Query parameters (see messaging connect):
//   ?bridge=auto&token=SECRET   reach the output through the bridge that served this page
//   (none)                      reach an output page open in this same browser

const params = new URLSearchParams(location.search);
const root = document.getElementById('app') as HTMLElement;

const connectDeps: ConnectDeps = {
  indexedDB,
  // Only Chrome and Edge have it; elsewhere the state stays in the browser and the bar says so.
  ...(typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
  'function'
    ? {
        showDirectoryPicker: (options: { mode: 'readwrite' }) =>
          (
            window as unknown as {
              showDirectoryPicker: (o: unknown) => Promise<never>;
            }
          ).showDirectoryPicker(options),
      }
    : {}),
  storage: localStorage,
  randomId: () => crypto.randomUUID().slice(0, 8),
  log: (line) => console.warn(line),
};

/** The state, or an in-memory one with a notice when the browser will not store anything. */
async function openState(): Promise<Connected> {
  try {
    return await connectState(connectDeps);
  } catch (error) {
    console.warn(`state: browser storage is not available: ${String(error)}`);
    const store = await openStore({
      backend: memoryBackend(null, 'Nowhere: this browser refuses to store anything'),
      machine: machineInfo(connectDeps),
    });
    return { store, folder: 'unsupported' };
  }
}

function Root(props: Omit<ShellProps, 'connected' | 'onConnected'> & { initial: Connected }) {
  const [connected, setConnected] = useState(props.initial);
  return <Shell {...props} connected={connected} onConnected={setConnected} />;
}

async function start(): Promise<void> {
  // Connect first. Clear and panic must work even if the data cannot be loaded.
  const { transport, kind } = connectFromParams(params, 'control', location);
  const link = createControlLink({ transport });

  let data: LoadedData | null = null;
  let dataError: string | null = null;
  try {
    data = await loadData({ dataBase: '../data', configUrl: '../config/scope.json' });
  } catch (error) {
    dataError =
      error instanceof DataError
        ? error.message
        : `Data could not be loaded: ${(error as Error).message}`;
  }

  const controller = createController(link, data);
  const initial = await openState();
  let reports: ReviewReports | null = null;
  if (data) {
    try {
      reports = await loadReports({
        base: new URL('../data/', location.href).href,
        manifest: data.manifest,
        season: data.season,
        sports: Object.keys(SPORT_LABEL) as (keyof typeof SPORT_LABEL)[],
      });
    } catch (error) {
      console.warn(`The reports could not be read: ${String(error)}`);
    }
  }
  // Replace the "Loading…" placeholder rather than rendering beside it.
  root.replaceChildren();
  render(
    <Root
      initial={initial}
      connectDeps={connectDeps}
      reports={reports}
      link={link}
      controller={controller}
      data={data}
      dataError={dataError}
      transportKind={kind}
      sharedParams={params}
    />,
    root,
  );
  document.body.dataset['ready'] = kind;
  (window as unknown as { __control: unknown }).__control = {
    link,
    controller,
    store: initial.store,
  };

  // After one visit the app works with no network: the worker keeps the app, and these files.
  await registerOffline();
  if (data) {
    const assetUrl = (path: string) => new URL(`../data/${path}`, location.href).href;
    await warmCache([...data.urls, ...logoUrls(data.season, assetUrl)]);
  }
}

start().catch((error: Error) => {
  root.textContent = `The control page failed to start: ${error.message}`;
  document.body.dataset['ready'] = 'failed';
});
