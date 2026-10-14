#!/usr/bin/env node
/**
 * Pretends to be the desktop agent + a device, so the server side (punch processing, live view, auto-absent)
 * can be tested without a ZKTeco device. Talks to the same /api/device-agent endpoints as the real agent.
 *
 * In the web app create a separate agent (e.g. "Simulator") and a device assigned to it, then:
 *
 *   node scripts/simulate-agent.mjs pair --server http://localhost:3000 --code ABCD-EFGH
 *   node scripts/simulate-agent.mjs config
 *   node scripts/simulate-agent.mjs punch --user 1 --user 2            # punch now
 *   node scripts/simulate-agent.mjs punch --user 1 --time 08:20        # today 08:20
 *   node scripts/simulate-agent.mjs punch --user 90001 --date 2026-10-13 --time 07:10
 *   node scripts/simulate-agent.mjs heartbeat                          # report devices online (auto-absent needs it)
 *
 * The agent key is kept in scripts/.simulated-agent.json (git-ignored).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const STATE_FILE = new URL('./.simulated-agent.json', import.meta.url)

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    server: { type: 'string' },
    code: { type: 'string' },
    user: { type: 'string', multiple: true },
    time: { type: 'string' },
    date: { type: 'string' },
    device: { type: 'string' },
  },
})
const command = positionals[0]

function loadState() {
  if (!existsSync(STATE_FILE)) throw new Error('Not paired yet. Run: pair --server <url> --code <code>')
  return JSON.parse(readFileSync(STATE_FILE, 'utf-8'))
}

async function call(server, path, { method = 'GET', body, key } = {}) {
  const res = await fetch(`${server.replace(/\/+$/, '').replace(/\/api$/, '')}/api/device-agent${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`)
  return json
}

async function pair() {
  if (!args.server || !args.code) throw new Error('pair needs --server and --code')
  const res = await call(args.server, '/pair', {
    method: 'POST',
    body: { pairing_code: args.code, machine_name: 'SIMULATOR', app_version: 'simulator' },
  })
  writeFileSync(STATE_FILE, JSON.stringify({ server: args.server, key: res.data.agent_key }, null, 2))
  console.log(`Paired as "${res.data.agent.name}" for ${res.data.institution.name}`)
}

async function config() {
  const { server, key } = loadState()
  const res = await call(server, '/config', { key })
  return res.data
}

async function heartbeat(cfg) {
  const { server, key } = loadState()
  await call(server, '/heartbeat', {
    method: 'POST',
    key,
    body: {
      app_version: 'simulator',
      machine_name: 'SIMULATOR',
      queue_pending: 0,
      devices: cfg.devices.map((d) => ({ device_id: d.id, status: 'online', serial_number: `SIM-${d.id}`, model: 'Simulator' })),
    },
  })
  console.log(`Heartbeat: ${cfg.devices.length} device(s) online`)
}

async function punch() {
  const users = args.user ?? []
  if (users.length === 0) throw new Error('punch needs at least one --user <device user ID>')
  const { server, key } = loadState()
  const cfg = await config()
  const device = args.device ? cfg.devices.find((d) => String(d.id) === args.device) : cfg.devices[0]
  if (!device) throw new Error('No device assigned to this agent. Add one in the web app and pick this agent.')

  // server_time is the institution's wall clock, so "today" / "now" match the server, not this PC
  const [today, now] = cfg.server_time.split(' ')
  const date = args.date ?? today
  const time = args.time ? (args.time.length === 5 ? `${args.time}:00` : args.time) : now
  const punches = users.map((u) => ({ device_id: device.id, device_user_id: u, punch_time: `${date} ${time}`, capture: 'pull' }))

  const res = await call(server, '/punches', { method: 'POST', key, body: { punches } })
  console.log(`Device "${device.name}": sent ${punches.length} punch(es) at ${date} ${time} →`, res.data)
  await heartbeat(cfg)
}

const commands = {
  pair,
  config: async () => console.log(JSON.stringify(await config(), null, 2)),
  heartbeat: async () => heartbeat(await config()),
  punch,
}

if (!commands[command]) {
  console.error('Usage: node scripts/simulate-agent.mjs <pair|config|punch|heartbeat> [options] (see the top of this file)')
  process.exit(1)
}
commands[command]().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
