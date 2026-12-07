import type { OverrideEntry } from '@extra-point/schema';
import { useMemo, useState } from 'preact/hooks';
import type { LoadedData } from '../data.ts';
import { SPORT_LABEL } from '../games.ts';
import {
  applyAll,
  browserPhotoDeps,
  checkOverride,
  cropPhoto,
  exportPermanent,
  removeOverride,
  setOverride,
  type PhotoDeps,
} from '../overrides/index.ts';
import {
  entityFields,
  hitForEntity,
  searchEntities,
  standingsRows,
  type EntityHit,
  type FieldRow,
} from '../review/entities.ts';
import {
  confirmedKeysText,
  groupIssues,
  unconfirmed,
  type ReviewReports,
} from '../review/reports.ts';
import type { Store } from '../state/index.ts';
import { download as defaultDownload } from './download.ts';
import { useStoreDoc } from './hooks.ts';

// The Review screen: what the Friday pull found, and the way to fix it. Everything here edits the
// override layer, never the data, so the next pull cannot undo a fix and a fix can always be taken back.

export interface ReviewProps {
  data: LoadedData;
  store: Store;
  reports: ReviewReports | null;
  /** The Actions page that reruns the weekly pull, when known. */
  actionsUrl: string | null;
  /** Load the newest published data. Asks first when something is on air. */
  onRefresh: () => void;
  onAir: boolean;
  download?: typeof defaultDownload;
  photoDeps?: PhotoDeps;
  copy?: (text: string) => Promise<void>;
}

const when = (iso: string) => new Date(iso).toLocaleString();

export function ReviewScreen(props: ReviewProps) {
  const { data, store, reports } = props;
  const week = data.snapshot.meta.week;
  const doc = useStoreDoc(store);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<EntityHit | null>(null);

  const base = { season: data.season, snapshot: data.snapshot };
  const applied = useMemo(
    () => applyAll(data.season, data.snapshot, doc.overrides, week),
    [data, doc.overrides, week],
  );
  const groups = useMemo(() => (reports ? groupIssues(reports) : []), [reports]);
  const hits = useMemo(() => searchEntities(base, query), [data, query]);
  const open_ = open;
  const missing = reports ? unconfirmed(reports.crosswalk) : [];
  const download = props.download ?? defaultDownload;

  const fix = (entity: string | null) => {
    if (!entity) return;
    const hit = hitForEntity(applied, entity);
    if (hit) setOpen(hit);
  };

  return (
    <section class="review" data-testid="review">
      <h2>This week’s data</h2>
      <dl class="facts">
        <dt>Week</dt>
        <dd>{week}</dd>
        <dt>Pulled</dt>
        <dd>{when(data.manifest.generatedAt)}</dd>
        <dt>Season data</dt>
        <dd>{data.season.meta.version}</dd>
        <dt>Sources</dt>
        <dd>
          {data.snapshot.meta.sources.map((s) => (
            <span class={`pill ${s.ok ? 'open' : 'closed'}`} key={s.name}>
              {s.name}: {s.ok ? 'ok' : 'failed'}
            </span>
          ))}
        </dd>
        <dt>Errors / warnings</dt>
        <dd>
          {data.manifest.errors} / {data.manifest.warnings}
        </dd>
      </dl>
      {data.lastRun && !data.lastRun.ok && (
        <p class="banner error" role="alert">
          The last weekly pull failed: {data.lastRun.message} This is the previous week’s data.
        </p>
      )}
      {applied.skipped.length > 0 && (
        <p class="banner warn" data-testid="skipped-overrides">
          {applied.skipped.length} saved edit{applied.skipped.length === 1 ? '' : 's'} could not be
          applied this week: {applied.skipped.map((s) => `${s.path} (${s.reason})`).join('; ')}
        </p>
      )}
      {reports?.problems.map((p) => (
        <p class="banner warn" key={p}>
          {p}
        </p>
      ))}

      <h2>Fix before air</h2>
      {groups.length === 0 && <p class="muted">Nothing flagged this week.</p>}
      {groups.map((g) => (
        <div class="issue-group" key={String(g.sport)}>
          <h3>
            {g.sport ? SPORT_LABEL[g.sport] : 'General'}{' '}
            <span class="muted">
              {g.errors} error{g.errors === 1 ? '' : 's'}, {g.warnings} warning
              {g.warnings === 1 ? '' : 's'}
            </span>
          </h3>
          <ul class="issues">
            {g.issues.map((i, n) => (
              <li class={`issue ${i.severity}`} key={`${i.code}${n}`}>
                <span class="sev">{i.severity === 'error' ? 'Error' : 'Warning'}</span>
                <span class="msg">{i.message}</span>
                {i.entity && hitForEntity(applied, i.entity) && (
                  <button type="button" onClick={() => fix(i.entity)}>
                    Fix
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}

      {missing.length > 0 && (
        <div data-testid="crosswalk">
          <h2>Confirm team matches</h2>
          <p class="muted">
            {missing.length} team match{missing.length === 1 ? '' : 'es'} not confirmed. A wrong
            match puts one school’s games on another. Check each school below, then add the keys to{' '}
            <code>confirmed</code> in <code>config/teams.json</code> and commit.
          </p>
          <table class="grid">
            <thead>
              <tr>
                <th>Sport</th>
                <th>School</th>
                <th>ESPN id</th>
                <th>Key</th>
              </tr>
            </thead>
            <tbody>
              {missing.map((m) => (
                <tr key={m.confirmAs + m.ourId}>
                  <td>{m.sport}</td>
                  <td>{m.school}</td>
                  <td>{m.espnId}</td>
                  <td>
                    <code>{m.confirmAs}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            onClick={() =>
              void (props.copy ?? navigator.clipboard.writeText.bind(navigator.clipboard))(
                confirmedKeysText(missing),
              )
            }
          >
            Copy the keys
          </button>
        </div>
      )}

      <h2>Browse and edit</h2>
      <input
        type="search"
        class="search"
        placeholder="Search a team, player, game or standings table"
        value={query}
        onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        aria-label="Search the data"
      />
      {query.trim() !== '' && (
        <ul class="hits" data-testid="hits">
          {hits.length === 0 && <li class="muted">Nothing matches.</li>}
          {hits.map((h) => (
            <li key={h.key}>
              <button type="button" class="link" onClick={() => setOpen(h)}>
                {h.label}
              </button>{' '}
              <span class="muted">{h.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {open_ && (
        <EntityEditor
          key={open_.key}
          hit={open_}
          base={base}
          applied={{ season: applied.season, snapshot: applied.snapshot }}
          overrides={doc.overrides}
          week={week}
          store={store}
          photoDeps={props.photoDeps ?? browserPhotoDeps}
          onClose={() => setOpen(null)}
        />
      )}

      <h2>Saved edits</h2>
      <OverrideList overrides={doc.overrides} week={week} store={store} />
      <p>
        <button
          type="button"
          onClick={() => {
            const out = exportPermanent(doc.overrides);
            download('overrides.json', 'application/json', out.json);
            for (const photo of out.photos) download(photo.fileName, photo.mime, photo.bytes);
          }}
          disabled={!doc.overrides.some((o) => o.scope === 'permanent')}
        >
          Export permanent edits
        </button>{' '}
        <span class="muted">
          Hand the file to the student lead to commit as <code>config/overrides.json</code>. Photos
          download as files for <code>config/manual/headshots/</code>.
        </span>
      </p>

      <h2>Get newer data</h2>
      <p>
        {props.actionsUrl ? (
          <a href={props.actionsUrl} target="_blank" rel="noreferrer">
            Open the weekly pull on GitHub
          </a>
        ) : (
          <span class="muted">Run the weekly pull from the repository’s Actions page.</span>
        )}{' '}
        <button type="button" onClick={props.onRefresh}>
          Load the newest data
        </button>
        {props.onAir && <span class="muted"> Something is on air: you will be asked first.</span>}
      </p>
      <p class="muted">Saved edits are kept and applied to the new data.</p>
    </section>
  );
}

function OverrideList(props: { overrides: readonly OverrideEntry[]; week: string; store: Store }) {
  const shown = props.overrides.filter((o) => o.scope === 'permanent' || o.week === props.week);
  if (shown.length === 0) return <p class="muted">No saved edits.</p>;
  return (
    <ul class="overrides" data-testid="override-list">
      {shown.map((o) => (
        <li key={`${o.scope}${o.path}`}>
          <span class={`badge ${o.scope}`}>{o.scope === 'week' ? 'this week' : 'permanent'}</span>{' '}
          <code>{o.path}</code> →{' '}
          {typeof o.value === 'string' && o.value.startsWith('data:')
            ? '(photo)'
            : o.value === null
              ? '(missing)'
              : String(o.value)}{' '}
          <button
            type="button"
            onClick={() => removeOverride(props.store, o.path, o.scope, props.week)}
          >
            Remove
          </button>
        </li>
      ))}
    </ul>
  );
}

interface EditorProps {
  hit: EntityHit;
  base: { season: LoadedData['season']; snapshot: LoadedData['snapshot'] };
  applied: { season: LoadedData['season']; snapshot: LoadedData['snapshot'] };
  overrides: readonly OverrideEntry[];
  week: string;
  store: Store;
  photoDeps: PhotoDeps;
  onClose: () => void;
}

function EntityEditor(props: EditorProps) {
  const { hit } = props;
  if (hit.kind === 'standings') {
    return (
      <div class="entity" data-testid="entity">
        <h3>
          {hit.label} <span class="muted">{hit.detail}</span>
        </h3>
        <table class="grid">
          <thead>
            <tr>
              <th>#</th>
              <th>Team</th>
              <th>Overall</th>
              <th>Conf.</th>
            </tr>
          </thead>
          <tbody>
            {standingsRows(props.applied, hit).map((r) => (
              <tr key={r[1]}>
                {r.map((c, i) => (
                  <td key={i}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p class="muted">Standings come from the sources and cannot be edited here.</p>
        <button type="button" onClick={props.onClose}>
          Close
        </button>
      </div>
    );
  }
  const rows = entityFields(props.base, props.applied, props.overrides, props.week, hit);
  return (
    <div class="entity" data-testid="entity">
      <h3>
        {hit.label} <span class="muted">{hit.detail}</span>
      </h3>
      <table class="grid fields">
        <thead>
          <tr>
            <th>Field</th>
            <th>Value</th>
            <th>Source</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <FieldEditor key={row.path} row={row} {...props} />
          ))}
        </tbody>
      </table>
      <button type="button" onClick={props.onClose}>
        Close
      </button>
    </div>
  );
}

function FieldEditor(props: EditorProps & { row: FieldRow }) {
  const { row, store, week } = props;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(row.value ?? '');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const save = (value: unknown, scope: OverrideEntry['scope']) => {
    const entry: OverrideEntry = {
      path: row.path,
      value,
      scope,
      week: scope === 'week' ? week : null,
    };
    const check = checkOverride(props.base.season, props.base.snapshot, entry);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setOverride(store, { path: row.path, value, scope }, week);
    setError(null);
    setEditing(false);
  };
  const clean = (v: string) => (row.type === 'color' ? v.trim().replace(/^#/, '') : v.trim());

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const cropped = await cropPhoto(file, props.photoDeps);
      setOverride(store, { path: row.path, value: cropped.dataUrl, scope: 'permanent' }, week);
      setNote(
        cropped.hasBackground
          ? 'This photo has a background, and it will show as a box. Use a cutout with a transparent background if you have one.'
          : null,
      );
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const shown =
    row.value === null ? (
      <span class="muted">(missing)</span>
    ) : row.type === 'color' ? (
      <>
        <span class="swatch" style={{ background: `#${row.value}` }} /> {row.value}
      </>
    ) : row.type === 'photo' ? (
      <>
        <img
          class="thumb"
          alt=""
          src={row.value.startsWith('data:') ? row.value : `../data/${row.value}`}
        />{' '}
        {row.value.startsWith('data:') ? '(your photo)' : row.value}
      </>
    ) : (
      row.value
    );

  return (
    <tr data-testid={`field-${row.path}`}>
      <td>{row.label}</td>
      <td>
        {editing && (row.type === 'text' || row.type === 'color') ? (
          <input
            type="text"
            value={text}
            aria-label={row.label}
            onInput={(e) => setText((e.target as HTMLInputElement).value)}
          />
        ) : (
          shown
        )}
        {row.override && (
          <>
            {' '}
            <span class={`badge ${row.override}`}>
              {row.override === 'week' ? 'this week' : 'permanent'}
            </span>
          </>
        )}
        {error && (
          <div class="field-error" role="alert">
            {error}
          </div>
        )}
        {note && <div class="muted">{note}</div>}
      </td>
      <td class="muted">
        {row.override ? `edited (was ${row.original ?? 'missing'})` : row.source}
      </td>
      <td class="actions">
        {row.type === 'readonly' ? null : row.type === 'photo' ? (
          <>
            <label class="button">
              Pick a file
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => void onPhoto((e.target as HTMLInputElement).files?.[0])}
              />
            </label>
            {row.value !== null && (
              <button type="button" onClick={() => save(null, 'permanent')}>
                Show as missing
              </button>
            )}
          </>
        ) : editing ? (
          <>
            <button
              type="button"
              onClick={() => save(clean(text), 'week')}
              disabled={clean(text) === ''}
            >
              This week only
            </button>
            <button
              type="button"
              onClick={() => save(clean(text), 'permanent')}
              disabled={clean(text) === ''}
            >
              Permanent
            </button>
            <button type="button" onClick={() => save(null, 'week')}>
              Show as missing
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError(null);
              }}
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              setText(row.value ?? '');
              setEditing(true);
            }}
          >
            Edit
          </button>
        )}
        {row.override && (
          <button
            type="button"
            onClick={() => removeOverride(store, row.path, row.override!, week)}
          >
            Undo edit
          </button>
        )}
      </td>
    </tr>
  );
}
