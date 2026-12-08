import { useState } from 'preact/hooks';
import type { ConnectDeps, Connected, FolderState } from '../state/index.ts';
import { allowRememberedFolder, chooseFolder, renameMachine } from '../state/index.ts';
import { download } from './download.ts';
import { useStoreDoc } from './hooks.ts';

// Where this PC keeps its work, and what to do when that is not a folder. The short "Saved: where"
// pill is always in the top bar, and anything that needs a person (no folder yet, a failed save)
// shows in a strip under it, because a producer who thinks their work is saved to OneDrive and it
// is not has a very bad Friday. This PC's name, Export and Import live in the Settings menu.

export interface StateBarProps {
  connected: Connected;
  deps: ConnectDeps;
  onConnected: (next: Connected) => void;
}

const HELP: Record<FolderState, string> = {
  'in-use': '',
  none: 'Your work is kept in this browser only. Choose a shared folder (OneDrive) to keep a copy.',
  'needs-permission': 'The folder you chose needs permission again. Click Allow folder.',
  unsupported:
    'This browser cannot keep work in a folder. Use Chrome or Edge, or Export to keep a copy.',
};

/** The small pill in the top bar: saved, saving or not saved, and where. */
export function SaveStatus({ connected }: Pick<StateBarProps, 'connected'>) {
  const status = connected.store.status();
  useStoreDoc(connected.store);
  return (
    <span
      class={`pill ${status.error ? 'closed' : status.dirty ? 'connecting' : 'open'}`}
      data-testid="statebar"
      title={status.where}
    >
      <span class="pulse" aria-hidden="true" />
      {status.error ? 'Not saved' : status.dirty ? 'Saving…' : 'Saved'}
      <span class="where">: {status.where}</span>
    </span>
  );
}

/** What needs a person: no folder yet, a failed save, a notice from the store. */
export function StateNotices({ connected, deps, onConnected }: StateBarProps) {
  const { store, folder } = connected;
  useStoreDoc(store);
  const status = store.status();
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (action: () => Promise<Connected | null>) => {
    try {
      const next = await action();
      if (next) onConnected(next);
      setProblem(null);
    } catch (error) {
      // Closing the folder picker is not an error.
      if ((error as { name?: string }).name !== 'AbortError')
        setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  const nothing = folder === 'in-use' && !status.error && !status.notice && !problem;
  if (nothing) return null;
  return (
    <div class="notices" data-testid="state-notices">
      {folder === 'none' && deps.showDirectoryPicker && (
        <button type="button" onClick={() => void run(() => chooseFolder(deps, store))}>
          Choose a folder
        </button>
      )}
      {folder === 'needs-permission' && (
        <button type="button" onClick={() => void run(() => allowRememberedFolder(deps, store))}>
          Allow folder
        </button>
      )}
      {folder !== 'in-use' && <span class="muted">{HELP[folder]}</span>}
      {status.error && (
        <span class="banner error" role="alert">
          {status.error}{' '}
          <button type="button" onClick={() => void store.retry()}>
            Try again
          </button>
        </span>
      )}
      {status.notice && (
        <span class="banner warn" role="status">
          {status.notice}{' '}
          <button type="button" onClick={() => store.dismissNotice()}>
            OK
          </button>
        </span>
      )}
      {problem && (
        <span class="banner error" role="alert">
          {problem}
        </span>
      )}
    </div>
  );
}

/** The gear: this PC's name, Export and Import (moving to another PC, or recovering one). */
export function SettingsMenu({ connected, deps }: Pick<StateBarProps, 'connected' | 'deps'>) {
  const { store } = connected;
  const doc = useStoreDoc(store);
  const [name, setName] = useState(doc.machine.name);
  const [problem, setProblem] = useState<string | null>(null);

  return (
    <details class="menu settings" data-testid="settings">
      <summary aria-label="Settings: this PC, export, import" title="Settings">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm8-3.5-.1-1.2 1.9-1.5-1.8-3.1-2.3.8a7.6 7.6 0 0 0-2-1.2L15 3.3h-3.6l-.6 2.5a7.6 7.6 0 0 0-2 1.2l-2.3-.8-1.8 3.1 1.9 1.5L8.4 12l.1 1.2-1.9 1.5 1.8 3.1 2.3-.8c.6.5 1.3.9 2 1.2l.6 2.5H15l.6-2.5c.7-.3 1.4-.7 2-1.2l2.3.8 1.8-3.1-1.9-1.5.1-1.2Z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
        </svg>
      </summary>
      <div class="menu-body">
        <label class="field">
          Name of this PC
          <input
            type="text"
            value={name}
            size={14}
            aria-label="Name of this PC"
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
            onBlur={() => {
              renameMachine(deps, name);
              store.update((d) => {
                d.machine.name = name.trim() || 'This PC';
              });
            }}
          />
        </label>
        <button
          type="button"
          onClick={() =>
            download(
              `extra-point-state-${doc.machine.name.replace(/\W+/g, '-')}.json`,
              'application/json',
              store.exportText(),
            )
          }
        >
          Export
        </button>
        <label class="button">
          Import
          <input
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const file = (e.target as HTMLInputElement).files?.[0];
              if (!file) return;
              try {
                store.importText(await file.text());
                setProblem(null);
              } catch (error) {
                setProblem(error instanceof Error ? error.message : String(error));
              }
            }}
          />
        </label>
        {problem && (
          <span class="banner error" role="alert">
            {problem}
          </span>
        )}
      </div>
    </details>
  );
}
