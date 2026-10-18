# SikkhaDesk Attendance Agent

Small Windows tray app that reads ZKTeco attendance devices (K50A and other models that speak the
standalone TCP protocol on port 4370) on the school LAN and uploads the raw punches to the SikkhaDesk
server. Everything else — device user IDs, late/absent rules, holidays, reports — is managed in the web app.

## How it works

1. In the web app: **Attendance → Devices → Add agent**. You get a one-time pairing code (valid 30 minutes).
2. On the school PC, install the agent and enter the server address and the pairing code.
3. In the web app, add the device (IP, port, Comm Key if set on the device) and choose this agent.

Every poll interval (from the server, default 60 s) the agent:

- reads each device's log count, and downloads the logs only when the count changed (or every 30 min),
- queues punches newer than the last one sent (`userData/queue.json`, survives restarts and internet outages),
- uploads the queue (`POST /api/device-agent/punches`, duplicates are ignored by the server),
- reports device health (`POST /api/device-agent/heartbeat`): online/offline, serial no., user/log counts, clock drift.

The agent key is stored encrypted with Windows DPAPI (`safeStorage`). Closing the window keeps the agent in the
tray; after pairing it starts with Windows (`--hidden`). Logs: `userData/logs/agent.log`.

## Development

```bash
npm install
npm run dev          # app with hot reload
npm run build:win    # installer in release/{version}/
```

## Updates

The installed agent updates itself from this repo's GitHub releases (`electron-updater`, settings under
`publish` in `electron-builder.json`). It checks one minute after start and then every 4 hours, downloads a
newer version in the background, waits for the running sync round to finish and installs it silently; the
agent starts again by itself (punches taken meanwhile stay on the device). The web app shows each agent's
version, and "Updating to vX" or "Update failed" while that happens. In the agent: tray menu → *Check for updates*.

The installer is per user (no admin rights needed, so updates never ask for them) and unsigned: the first
install shows Windows SmartScreen → *More info* → *Run anyway*. Updates do not show it.

### Releasing a new version

1. Bump `version` in `package.json` (e.g. `1.0.1`), run `npm install` so `package-lock.json` follows, commit.
2. Tag and push: `git tag v1.0.1 && git push origin main v1.0.1`.
3. GitHub Actions (`.github/workflows/release.yml`) builds the installer and uploads it to a **draft** release.
4. Download the installer from the draft, test it on a PC with a device.
5. Publish the draft. Agents pick it up within 4 hours. Never delete or replace the files of a published
   release; ship a new version instead.

Anyone who can push tags or publish releases on this repo can ship code to every school PC: keep 2FA on and
that access small.

## Device bench test

Before rolling out a new device model, run the bench test from a PC on the device's network:

```bash
node scripts/k50a-bench.mjs --ip 192.168.1.201                 # read-only: info, users, full log download
node scripts/k50a-bench.mjs --ip 192.168.1.201 --commkey 123   # device with a Comm Key
node scripts/k50a-bench.mjs --ip 192.168.1.201 --realtime 60   # punch during these 60 s
node scripts/k50a-bench.mjs --ip 192.168.1.201 --test-user --card 1234567890   # adds + deletes a test user
```

It writes a JSON report and prints findings (Comm Key, uid/card limits of zkteco-js, clock drift, download speed).

## Known zkteco-js limits

- No Comm Key support — the agent does its own `CMD_AUTH`.
- `setUser` accepts uid ≤ 3000 and writes the card number as 16 bit (cards above 65535 fail).
