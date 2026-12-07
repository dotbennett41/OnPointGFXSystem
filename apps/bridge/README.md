# The bridge

A small Node script run on the graphics PC. It does five jobs:

1. Serves the app, theme and data from one folder, so nothing needs the internet on air.
2. Relays every message from one client to all the others.
3. Remembers what is on air, and answers an output that reloads.
4. Saves that to `program.json` in the state folder, so restarting the bridge remembers it too.
5. Keeps published episodes (below), so a rundown built on one PC can be loaded on another.

## Start it

`npm start` from the repository root builds the site and runs the bridge on it. To run only the bridge:

```bash
node apps/bridge/src/main.ts --root dist/site --state bridge-state --token SECRET
```

| Option           | Default        | Notes                                                           |
| ---------------- | -------------- | --------------------------------------------------------------- |
| `--root`         | none           | Folder to serve. Without it only the relay and `/health` answer |
| `--state`        | `bridge-state` | Where `program.json` lives                                      |
| `--port`         | 8787           |                                                                 |
| `--host`         | `0.0.0.0`      | `127.0.0.1` keeps it to this PC                                 |
| `--token`        | none           | Clients must connect with `&token=SECRET`. Also `BRIDGE_TOKEN`  |
| `--cert` `--key` | none           | Serve https and wss. Also `BRIDGE_CERT` and `BRIDGE_KEY`        |

It prints the address to use from the other PC. `/health` reports how many control and output clients are connected.

Connect to `ws://<address>:8787/bridge?role=control` (or `role=output`, plus `&token=` if set).

## Published episodes

The control app's Publish writes a numbered episode file, and Load reads it. When the two rooms share a
folder (OneDrive, a network drive) that is the folder transport. When they only share the bridge, the
bridge keeps the files in `episodes/` inside its state folder:

| Call                | Does                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `GET /episodes`     | Lists versions, newest first, with each one's week and name                                                              |
| `GET /episodes/<n>` | Returns version `n` exactly as it was sent                                                                               |
| `PUT /episodes/<n>` | Stores version `n` once. `409` if it exists, `400` if the body is not an episode or says another number, `413` over 5 MB |

A version is never replaced or deleted by the bridge. It does not read the rundown inside, so a newer
episode format needs no change here. With a token set, every call needs `?token=…` and a page from
another address may call it. With no token, only pages the bridge served may. Delete files from
`episodes/` by hand if you need to start over.

## Security

The bridge is open to everyone on the room network unless you set a token, and anyone who connects as `control` can put a graphic on air. Set a token on any shared network. The bridge also refuses a client that sends messages claiming a different role, and refuses messages over 1 MB.

## Important: plain http and the control page

A page opened over plain `http://192.168.x.x` from another PC is not a secure context in Chrome and Edge. Secure contexts are required for the **File System Access API** (the state file folder) and for **service workers** (offline). A page opened as `http://localhost` is fine.

So the control page can reach the bridge two ways without losing those:

- **The control app runs on the graphics PC's own browser or OBS dock** (localhost), or
- **The bridge serves https** with a certificate the control-room PC trusts (`--cert`, `--key`). A self-signed certificate works after a one-time "continue" in the browser on that PC, but it needs the Phase 0 spike 4 answer on the control-room browser policy.

Mixed content also blocks `ws://` from an https page such as GitHub Pages, so the control page cannot be loaded from Pages and talk to a plain `ws://` bridge. Use `wss://` with the certificate above. This is recorded as an open question in the phase report.

## What it does not do yet

- Pull the newest snapshot from Pages when online. Until then, copy the `data` branch into the served folder.
