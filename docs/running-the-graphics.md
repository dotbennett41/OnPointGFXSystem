# Running the graphics

The control app has three screens: **Review** (check and fix the data), **Rundown** (build the show)
and **Live** (run it from the keys). The simple Phase 1 page, where you pick a game and take it, is
still at `…/control/?bridge=auto&classic=1` as a plain fallback.

## Start it (any PC with Node 20 or newer)

```bash
npm install
npm start
```

`npm start` builds the site and starts the bridge, which serves the pages and relays messages
between them. It prints the addresses. On a clean checkout there is no real data yet, so it
includes **sample data**, and the control page says "Demo data" in a banner. Real data comes from
the weekly pull (see runbook-data.md): put the `data` branch in `./data` and rebuild.

Open the control page from the bridge's own address:

```
http://localhost:8787/control/?bridge=auto
```

## Add the output to OBS

1. Add a **Browser** source. Size **1920 by 1080**.
2. Paste the **OBS browser source** address from the control page (`…/output/?bridge=auto&mode=transparent`).
3. Leave custom CSS empty. The page is transparent, so OBS composites it over your video.

If a bridge token is set, the control page's addresses include it.

**No OBS yet?** Use the **chroma green** address in a full-screen browser window and key green in the
switcher, or the **luma key** address (white graphics on black) for a luma keyer. The title-safe
outline and a checkerboard are for looking at the output in an ordinary browser:
`…/output/?bridge=auto&bg=checker&guide=1`. Never use those two on air.

## Output page addresses

| Parameter    | Meaning                                                         |
| ------------ | --------------------------------------------------------------- |
| `mode`       | `transparent` (default), `green` or `key`                       |
| `bridge`     | `auto` for the bridge that served the page, or `ws://host:8787` |
| `token`      | The bridge token, if one is set                                 |
| `channel`    | Name for same-browser mode (default `extra-point`)              |
| `theme`      | Theme folder, default `studio-gray`                             |
| `bg=checker` | A checkerboard behind a transparent output, for looking at it   |
| `guide=1`    | The title-safe outline, for looking at it                       |

With no `bridge`, the control and output pages talk over BroadcastChannel, which only works
between two windows of the **same browser**. OBS's browser source is a different program, so OBS
needs `bridge=auto`.

## The three screens

**Review.** The week's data, every error and warning from the weekly pull grouped by sport (the Fix
button opens the field), and a search for any team, player, game or standings table. Edit a field for
this week only or permanently, or upload a photo. **Export permanent edits** gives the file for the
student lead to commit as `config/overrides.json`.

**Rundown.** Press **New from the show template**, then add items from the picker ("standings football",
"player card smith"). Each row has a thumbnail drawn by the real output page, a status (ready, warning,
blocked, with the reason) and whether its images are saved for offline. Click a row to change what it
is about, type its text, hide optional pieces. Drag rows, or use the arrows, to reorder; Delete can be
undone. **Publish for the control room** writes a numbered version and says whether the rundown has
changed since the last one.

**Live.** The rundown on the left, **Preview** (the item Enter will take next) and **Program** (what
is on air) in the middle, **Quick fix** on the right. The top edge is green and the chip says
**Keys on** while this window can hear the keyboard. If it says **Keys OFF**, click the page.

## Two rooms

The show can be built on one PC and run from another.

1. In the **build room**, choose a shared folder in the bar at the top (OneDrive or a network drive),
   or open the page from the bridge. Press **Publish**.
2. In the **control room**, open Live. The Load panel lists the versions. Press **Load**. If the
   version was built for a different week or season data, it says so and waits until you choose
   **Load anyway**.
3. If the producer publishes again during the show, a notice appears and **nothing changes** until you
   press **Accept**. Accepting never touches what is on air. It does drop the quick fixes made on this
   PC, and the notice says how many.

The shared folder is tried first, then the bridge. Give each PC a name in the bar ("Build room",
"Control room"): it appears on the versions. Loading copies the version onto the control-room PC, so
the show keeps running if the folder or the bridge goes away.

## Keys (Live screen only)

| Key           | Does                                                                  |
| ------------- | --------------------------------------------------------------------- |
| Enter         | Take the preview item to air. The preview moves to the next item      |
| Esc           | Clear the layer of the most recent take, with its exit animation      |
| Shift + Esc   | Panic: cut every layer at once. Works on every screen                 |
| Up / Down     | Move the preview                                                      |
| Digits, Enter | Jump the preview to that item number. A bare Enter is a normal take   |
| U             | Update what is on air, in place, from the rundown (after a quick fix) |
| B             | Corner bug on or off                                                  |
| G             | Title-safe guide on or off, in the preview only                       |

Typing in a text box never takes, updates or clears anything. Shift+Esc works even inside a text
box, so a cut can never be trapped behind a field. Esc in a text box leaves the box. Taking a
full-screen graphic clears the lower third; a lower third over a full-screen graphic leaves it up.

**Quick fix.** Pick an item, then change its typed text (a name, a headline) or one text value of its
data. It is saved on this PC only and marked **Local**. It changes the next take; press **U** to
change what is already on air. **Undo fix** removes it.

## What happens when something goes wrong

- **The output page reloads, or OBS restarts:** it asks the bridge what is on air and redraws it with
  no animation. The bridge also remembers it across a restart.
- **The bridge or the network drops:** both pages reconnect by themselves with no reload. The top
  pill on Live shows the connection. A cut while it is down says it was **not sent**.
- **The control page is closed or reloaded:** the loaded version and your quick fixes come back from
  the state file. Leaving Live with something on air asks first.
- **A graphic cannot be drawn** (a missing logo, data in the wrong shape): the problem appears in the
  Output log on Live, never on screen. A bad take leaves what was on air untouched.
- **The control page cannot load data:** a red banner says why and links to the basic page, which can
  still take a lower third. Clear and Panic still work.
- **The weekly pull failed:** an amber banner says so, and the previous week's data is shown.
- **The state could not be saved:** the bar at the top says **Not saved**, and closing the tab asks
  first. Choose a folder, or press Export to keep a copy.

## Offline

After one visit, both pages open with no internet. A service worker keeps the app, the theme and
fonts, and the last data. Online, new data appears at once. Offline, the last copy opens.

- The worker needs a **secure context**: `localhost`, or `https`. A page opened over plain
  `http://192.168.x.x` from another PC has no service worker. See apps/bridge/README.md for the
  two ways around that. Nothing else in the system needs the internet on air.
- An updated version waits until every open page is closed, so an output page that is on air is
  never swapped under you. **Reload the pages to get a new version.**

## Pages

The same site is published to GitHub Pages by the weekly job (control at `…/control/`). Pages is
https, and a browser refuses to connect an https page to a plain `ws://` bridge, so a page loaded
from Pages cannot reach a bridge until the bridge serves `wss://` (`--cert` and `--key`). Open
questions are recorded in the phase report.
