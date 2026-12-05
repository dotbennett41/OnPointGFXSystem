import { connectFromParams, createControlLink } from '@extra-point/messaging';
import { render } from 'preact';
import { registerOffline, warmCache } from '../../shared/offline.ts';
import { App } from './app.tsx';
import { createController } from './controller.ts';
import { DataError, loadData, logoUrls, type LoadedData } from './data.ts';
import './control.css';

// The control page. Query parameters (see messaging connect):
//   ?bridge=auto&token=SECRET   reach the output through the bridge that served this page
//   (none)                      reach an output page open in this same browser

const params = new URLSearchParams(location.search);
const root = document.getElementById('app') as HTMLElement;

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
  // Replace the "Loading…" placeholder rather than rendering beside it.
  root.replaceChildren();
  render(
    <App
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
  (window as unknown as { __control: unknown }).__control = { link, controller };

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
