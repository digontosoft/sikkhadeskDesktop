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
