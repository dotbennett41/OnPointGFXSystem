// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createControlLink, createMemoryHub } from '@extra-point/messaging';
import { SeasonData, Snapshot } from '@extra-point/schema';
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import type { LoadedData } from '../data.ts';
import type { ReviewReports } from '../review/reports.ts';
import { memoryBackend, openStore, type Connected, type ConnectDeps } from '../state/index.ts';
import { ReviewScreen } from './review.tsx';
import { ageText, Shell } from './shell.tsx';
import { actionsUrl } from './download.ts';

const season = SeasonData.parse(seasonJson);
const snapshot = Snapshot.parse(snapshotJson);
const data: LoadedData = {
  manifest: {
    schemaVersion: 1,
    generatedAt: '2027-02-12T10:04:12.000Z',
    week: '2027-W06',
    snapshot: 's.json',
    report: 'r.json',
    seasonData: 'season.json',
    errors: 0,
    warnings: 1,
  },
  season,
  snapshot,
  lastRun: null,
  timezone: 'America/Chicago',
  demo: true,
  urls: [],
};
const reports: ReviewReports = {
  weekly: {
    kind: 'weekly',
    generatedAt: '2027-02-12T10:00:00.000Z',
    week: '2027-W06',
    season: '2026-27',
    issues: [
      {
        severity: 'warning',
        code: 'player_no_headshot',
        message: 'Marcus Hale has no photo',
        sport: 'mbb',
        entity: 'players.wku-mbb-0012',
      },
      { severity: 'error', code: 'x', message: 'Something general', sport: null, entity: null },
    ],
    notes: [],
  },
  seasonReports: [],
  crosswalk: [
    {
      sport: 'mbb',
      ourId: 'liberty',
      school: 'Liberty',
      conference: 'CUSA',
      espnId: '2335',
      confirmAs: 'mbb:2335',
      confirmed: false,
    },
  ],
  problems: [],
};

// The real Live screen draws preview iframes, which happy-dom cannot load. Its keys are tested
// through the director (live/live.test.ts), the screen in live-screen.test.tsx and the browser
// tests; here it is a stand-in, so these tests are about the frame around it.
vi.mock('./live.tsx', () => ({ LiveScreen: () => <div data-testid="live" /> }));

const mount = document.createElement('div');
document.body.append(mount);
afterEach(() => act(() => render(null, mount)));

const open = () => openStore({ backend: memoryBackend(), machine: { id: 'pc', name: 'PC' } });
const $ = <T extends Element>(sel: string) => mount.querySelector<T>(sel)!;
const text = () => mount.textContent ?? '';
const click = async (el: Element) => {
  await act(() => {
    (el as HTMLElement).click();
  });
};
const typeInto = async (el: HTMLInputElement, value: string) => {
  await act(() => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const buttonWith = (label: string, within: ParentNode = mount) =>
  [...within.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;

async function reviewScreen(extra: Partial<Parameters<typeof ReviewScreen>[0]> = {}) {
  const store = await open();
  await act(() =>
    render(
      <ReviewScreen
        data={data}
        store={store}
        reports={reports}
        actionsUrl={null}
        onRefresh={() => {}}
        onAir={false}
        {...extra}
      />,
      mount,
    ),
  );
  return store;
}

describe('the Review screen', () => {
  it('shows the week, when it was pulled, and what is flagged, grouped by sport', async () => {
    await reviewScreen();
    expect(text()).toContain('2027-W06');
    expect(text()).toContain('Marcus Hale has no photo');
    expect(text()).toContain('Something general');
    expect(text()).toContain("Men's basketball");
    expect(text()).toContain('General');
  });

  it('says so when nothing is flagged', async () => {
    await reviewScreen({ reports: { ...reports, weekly: null, crosswalk: [] } });
    expect(text()).toContain('Nothing flagged this week.');
  });

  it('a failed weekly pull is a banner that says the data is last week’s', async () => {
    await reviewScreen({
      data: {
        ...data,
        lastRun: {
          ranAt: '2027-02-12T10:00:00.000Z',
          ok: false,
          week: null,
          errors: 1,
          warnings: 0,
          message: 'ESPN was down.',
        },
      },
    });
    expect($('[role=alert]').textContent).toContain('ESPN was down.');
    expect($('[role=alert]').textContent).toContain('previous week’s data');
  });

  it('Fix opens the field, an edit is saved as an override, and the screen shows it', async () => {
    const store = await reviewScreen();
    await click(buttonWith('Fix'));
    const row = $('[data-testid="field-players.wku-mbb-0012.displayName"]');
    expect(row.textContent).toContain('Marcus Hale');
    await click(buttonWith('Edit', row));
    await typeInto(row.querySelector('input')!, 'Marc Hale');
    await click(buttonWith('Permanent', row));
    expect(store.get().overrides).toEqual([
      {
        path: 'players.wku-mbb-0012.displayName',
        value: 'Marc Hale',
        scope: 'permanent',
        week: null,
      },
    ]);
    const after = $('[data-testid="field-players.wku-mbb-0012.displayName"]');
    expect(after.textContent).toContain('Marc Hale');
    expect(after.textContent).toContain('permanent');
    expect(after.textContent).toContain('was Marcus Hale');
    expect($('[data-testid="override-list"]').textContent).toContain('Marc Hale');
  });

  it('“this week only” saves a week override, and Undo edit takes it away', async () => {
    const store = await reviewScreen();
    await click(buttonWith('Fix'));
    const row = () => $('[data-testid="field-players.wku-mbb-0012.hometown"]');
    await click(buttonWith('Edit', row()));
    await typeInto(row().querySelector('input')!, 'Lagos');
    await click(buttonWith('This week only', row()));
    expect(store.get().overrides[0]).toMatchObject({
      scope: 'week',
      week: '2027-W06',
      value: 'Lagos',
    });
    await click(buttonWith('Undo edit', row()));
    expect(store.get().overrides).toEqual([]);
  });

  it('a value the schema refuses is explained and not saved', async () => {
    const store = await reviewScreen();
    await click(buttonWith('Fix'));
    const row = () => $('[data-testid="field-players.wku-mbb-0012.displayName"]');
    await click(buttonWith('Edit', row()));
    await click(buttonWith('Show as missing', row()));
    expect(row().querySelector('[role=alert]')!.textContent).toMatch(/does not fit/);
    expect(store.get().overrides).toEqual([]);
  });

  it('search finds a player and opens their fields', async () => {
    await reviewScreen();
    await typeInto($('input[type=search]'), 'hale');
    expect($('[data-testid="hits"]').textContent).toContain('Marcus Hale');
    await click(buttonWith('Marcus Hale', $('[data-testid="hits"]')));
    expect($('[data-testid="entity"]').textContent).toContain('Jersey number');
  });

  it('a standings table can be browsed and says it cannot be edited', async () => {
    await reviewScreen();
    await typeInto($('input[type=search]'), 'standings');
    await click(
      buttonWith(snapshot.standings[0]!.conference + ' standings', $('[data-testid="hits"]')),
    );
    expect($('[data-testid="entity"]').textContent).toContain('cannot be edited here');
  });

  it('a photo chosen for a player is cropped and saved as a permanent override', async () => {
    const store = await reviewScreen({
      photoDeps: {
        decode: async () => ({
          width: 10,
          height: 10,
          alpha: () => new Uint8ClampedArray(100).fill(255),
          render: async () => 'data:image/webp;base64,QQ==',
        }),
      },
    });
    await click(buttonWith('Fix'));
    const row = $('[data-testid="field-players.wku-mbb-0012.headshot.cutout"]');
    const input = row.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File(['x'], 'me.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file] });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(store.get().overrides).toEqual([
      {
        path: 'players.wku-mbb-0012.headshot.cutout',
        value: 'data:image/webp;base64,QQ==',
        scope: 'permanent',
        week: null,
      },
    ]);
    // A flat photo with no transparency says its background will show.
    expect($('[data-testid="field-players.wku-mbb-0012.headshot.cutout"]').textContent).toContain(
      'has a background',
    );
  });

  it('lists the unconfirmed team matches and copies their keys', async () => {
    const copy = vi.fn(async () => {});
    await reviewScreen({ copy });
    expect($('[data-testid="crosswalk"]').textContent).toContain('mbb:2335');
    await click(buttonWith('Copy the keys'));
    expect(copy).toHaveBeenCalledWith('"mbb:2335"');
  });

  it('Export hands over the permanent edits as overrides.json', async () => {
    const download = vi.fn();
    const store = await reviewScreen({ download });
    expect(buttonWith('Export permanent edits').disabled).toBe(true);
    await act(() => {
      store.update((d) => {
        d.overrides.push({
          path: 'players.a.hometown',
          value: 'X',
          scope: 'permanent',
          week: null,
        });
      });
    });
    await click(buttonWith('Export permanent edits'));
    expect(download).toHaveBeenCalledWith(
      'overrides.json',
      'application/json',
      expect.stringContaining('players.a.hometown'),
    );
  });

  it('saved edits that no longer apply to the data are called out', async () => {
    const store = await reviewScreen();
    await act(() => {
      store.update((d) => {
        d.overrides.push({
          path: 'players.gone.hometown',
          value: 'X',
          scope: 'permanent',
          week: null,
        });
      });
    });
    expect($('[data-testid="skipped-overrides"]').textContent).toContain('players.gone.hometown');
  });

  it('Load the newest data calls back, and says it asks first when something is on air', async () => {
    const onRefresh = vi.fn();
    await reviewScreen({ onRefresh, onAir: true });
    expect(text()).toContain('you will be asked first');
    await click(buttonWith('Load the newest data'));
    expect(onRefresh).toHaveBeenCalled();
  });
});

describe('actionsUrl', () => {
  it('knows the repository from a GitHub Pages address, and nothing else', () => {
    expect(
      actionsUrl({ hostname: 'someone.github.io', pathname: '/the-repo/control/' }, 'weekly.yml'),
    ).toBe('https://github.com/someone/the-repo/actions/workflows/weekly.yml');
    expect(actionsUrl({ hostname: 'localhost', pathname: '/control/' }, 'weekly.yml')).toBeNull();
    expect(actionsUrl({ hostname: 'someone.github.io', pathname: '/' }, 'weekly.yml')).toBeNull();
  });
});

describe('the shell', () => {
  async function shell(extra: Record<string, unknown> = {}) {
    const hub = createMemoryHub();
    const link = createControlLink({ transport: hub.connect() });
    const panic = vi.spyOn(link, 'panic');
    const store = await open();
    const connected: Connected = { store, folder: 'none' };
    const deps = {
      indexedDB: undefined,
      storage: undefined,
      randomId: () => 'x',
    } as unknown as ConnectDeps;
    await act(() =>
      render(
        <Shell
          link={link}
          data={data}
          dataError={null}
          transportKind="broadcast"
          sharedParams={new URLSearchParams()}
          connected={connected}
          connectDeps={deps}
          reports={reports}
          onConnected={() => {}}
          page={{ hostname: 'localhost', pathname: '/' }}
          {...extra}
        />,
        mount,
      ),
    );
    return { link, panic, store };
  }

  it('starts on Live, and the top bar moves between Edit, Live and the data screen', async () => {
    await shell();
    expect($('.topbar .current').textContent).toBe('Live');
    await click($('[data-testid="tab-data"]'));
    expect($('[data-testid="review"]')).toBeTruthy();
    await click(buttonWith('Edit'));
    expect($('[data-testid="rundown"]')).toBeTruthy();
    expect(mount.querySelector('[data-testid="review"]')).toBeNull();
  });

  it('Shift+Esc cuts everything on Review and Rundown, and the Clear button on every screen', async () => {
    const { panic } = await shell({ initialScreen: 'review' });
    await act(() => {
      dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', shiftKey: true, cancelable: true }),
      );
    });
    expect(panic).toHaveBeenCalledTimes(1);
    await click($('[data-testid="clear-all"]') as HTMLElement);
    expect(panic).toHaveBeenCalledTimes(2);
    await click(buttonWith('Edit'));
    await act(() => {
      dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', shiftKey: true, cancelable: true }),
      );
    });
    expect(panic).toHaveBeenCalledTimes(3);
    // Edit has no Clear button (Publish is there instead), but the key still works.
    expect(mount.querySelector('[data-testid="clear-all"]')).toBeNull();
  });

  it('gives Edit and Live a place in the top bar for their own controls, and Review none', async () => {
    await shell({ initialScreen: 'live' });
    expect(mount.querySelector('.topbar .bar-slot')).toBeTruthy();
    await click($('[data-testid="tab-edit"]'));
    expect(mount.querySelector('.topbar .bar-slot')).toBeTruthy();
    await click($('[data-testid="tab-data"]'));
    expect(mount.querySelector('.topbar .bar-slot')).toBeNull();
  });

  it('on Edit, Publish is in the top bar where Clear is on the other screens', async () => {
    await shell({ initialScreen: 'rundown' });
    await click(buttonWith('New blank rundown'));
    const publish = $('.topbar [data-testid="publish"]');
    expect(publish).toBeTruthy();
    expect(publish.querySelector('button')!.getAttribute('aria-label')).toBe(
      'Publish for the control room',
    );
    // The show menu, sport and search are in the bar too.
    expect($('.topbar [data-testid="show-menu"]')).toBeTruthy();
    expect($('.topbar select[aria-label="Sport for new items"]')).toBeTruthy();
    expect($('.topbar input[aria-label="Add an item"]')).toBeTruthy();
    await click($('[data-testid="tab-live"]'));
    expect(mount.querySelector('.topbar [data-testid="publish"]')).toBeNull();
    expect(mount.querySelector('.topbar [data-testid="show-menu"]')).toBeNull();
  });

  it('has one cut-everything button, labelled Clear, on Live and Review, and none on Edit', async () => {
    await shell({ initialScreen: 'live' });
    for (const [screen, count] of [
      ['tab-live', 1],
      ['tab-edit', 0],
      ['tab-data', 1],
    ] as const) {
      await click($(`[data-testid="${screen}"]`));
      const clears = [...mount.querySelectorAll('button')].filter(
        (b) => b.dataset['testid'] === 'clear-all',
      );
      expect(clears).toHaveLength(count);
      if (count) expect(clears[0]!.textContent).toBe('Clear');
    }
  });

  it('on Live the shell leaves Shift+Esc to the Live screen, so it is not handled twice', async () => {
    const { panic } = await shell({ initialScreen: 'live' });
    await act(() => {
      dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', shiftKey: true, cancelable: true }),
      );
    });
    expect(panic).not.toHaveBeenCalled();
  });

  it('leaving Live with something on air asks first, and stays if the answer is no', async () => {
    const confirm = vi.fn(() => false);
    const { link } = await shell({ initialScreen: 'live', confirm });
    link.take('full', { id: 'g', template: 'final-score', data: {} });
    await click($('[data-testid="tab-data"]'));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect($('.topbar .current').textContent).toBe('Live');
    confirm.mockReturnValue(true);
    await click($('[data-testid="tab-data"]'));
    expect($('.topbar .current').textContent).toContain('Week');
  });

  it('leaving Live with nothing on air does not ask', async () => {
    const confirm = vi.fn(() => false);
    await shell({ initialScreen: 'live', confirm });
    await click($('[data-testid="tab-data"]'));
    expect(confirm).not.toHaveBeenCalled();
    expect($('.topbar .current').textContent).toContain('Week');
  });

  it('shows where the state is kept and offers a folder when there is none', async () => {
    await shell({ initialScreen: 'review' });
    expect($('[data-testid="statebar"]').textContent).toContain('Saved: Memory');
    expect($('[data-testid="state-notices"]').textContent).toContain('kept in this browser only');
  });

  it('says how old the data is for the chip', () => {
    const day = 86_400_000;
    expect(ageText(1000, 1000 + 3600_000)).toBe('today');
    expect(ageText(0, day)).toBe('1 day ago');
    expect(ageText(0, 3 * day + 5)).toBe('3 days ago');
    expect(ageText(Number.NaN, 5)).toBeNull();
  });

  it('with no data, Review says why instead of crashing', async () => {
    await shell({ initialScreen: 'review', data: null, dataError: 'The snapshot is missing.' });
    expect($('[role=alert]').textContent).toContain('The snapshot is missing.');
  });
});
