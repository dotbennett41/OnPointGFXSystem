# Running the graphics

This is the walking-skeleton version: pick a game, take it to air, clear it. The full Live
screen, rundowns and the state file come in later phases.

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

## Keys

| Key         | Does                                                             |
| ----------- | ---------------------------------------------------------------- |
| Enter       | Take the graphic on the current tab                              |
| U           | Update the graphic already on air with what is on the tab now    |
| Esc         | Clear the layer of the most recent take, with its exit animation |
| Shift + Esc | Panic: cut every layer at once                                   |

Typing in a text box never takes, updates or clears anything. Shift+Esc works even inside a text
box, so a cut can never be trapped behind a field. Esc in a text box leaves the box.

## What happens when something goes wrong

- **The output page reloads, or OBS restarts:** it asks the bridge what is on air and redraws it with
  no animation. The bridge also remembers it across a restart.
- **The bridge or the network drops:** both pages reconnect by themselves with no reload. The
  control page's top pill shows the connection.
- **A graphic cannot be drawn** (a missing logo, data in the wrong shape): the problem appears in
  the control page's **Output log**, never on screen. A bad take leaves what was on air untouched.
- **The control page cannot load data:** a red banner says why. Clear and Panic still work, and a
  lower third (typed by hand) can still be taken.
- **The weekly pull failed:** an amber banner says so, and the previous week's data is shown.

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
