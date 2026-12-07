import { useState } from 'preact/hooks';
import type { ConnectDeps, Connected, FolderState } from '../state/index.ts';
import { allowRememberedFolder, chooseFolder, renameMachine } from '../state/index.ts';
import { download } from './download.ts';
import { useStoreDoc } from './hooks.ts';

// Where this PC keeps its work, and what to do when that is not a folder. Always visible, because a
// producer who thinks their work is saved to OneDrive and it is not has a very bad Friday.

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

export function StateBar({ connected, deps, onConnected }: StateBarProps) {
  const { store, folder } = connected;
  const doc = useStoreDoc(store);
  const status = store.status();
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState(doc.machine.name);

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

  return (
    <div class="statebar" data-testid="statebar">
      <span class={`pill ${status.error ? 'closed' : status.dirty ? 'connecting' : 'open'}`}>
        {status.error ? 'Not saved' : status.dirty ? 'Saving…' : 'Saved'}: {status.where}
      </span>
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
      <label class="muted">
        This PC{' '}
        <input
          type="text"
          value={name}
          size={12}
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
