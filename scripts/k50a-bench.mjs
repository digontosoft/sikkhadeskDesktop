#!/usr/bin/env node
/**
 * P0 bench test for a ZKTeco device (target: K50A) using zkteco-js.
 *
 * Read-only by default. Device-modifying tests run only with explicit flags.
 *
 * Usage:
 *   node scripts/k50a-bench.mjs --ip 192.168.1.201
 *   node scripts/k50a-bench.mjs --ip 192.168.1.201 --commkey 123
 *   node scripts/k50a-bench.mjs --ip 192.168.1.201 --realtime 60
 *   node scripts/k50a-bench.mjs --ip 192.168.1.201 --test-user --card 1234567890
 *   node scripts/k50a-bench.mjs --ip 192.168.1.201 --sync-time
 *
 * Flags:
 *   --ip <addr>         device IP (required)
 *   --port <n>          device port (default 4370)
 *   --timeout <ms>      socket timeout (default 10000)
 *   --commkey <n>       device Comm Key, if set on the device (Menu > Comm. > Comm Key)
 *   --realtime <sec>    listen for live punches for N seconds (punch on the device meanwhile)
 *   --test-user         add a temporary user, read it back, then delete it   [modifies device]
 *   --card <number>     card number to use with --test-user
 *   --sync-time         set device clock to this PC's clock                  [modifies device]
 *   --out <file>        report path (default k50a-report-<timestamp>.json)
 *
 * Never clears attendance logs or users.
 */
import Zkteco from 'zkteco-js'
import { parseArgs } from 'node:util'
import { writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'

const CMD_CONNECT = 1000
const CMD_AUTH = 1102
const CMD_ACK_OK = 2000
const CMD_ACK_UNAUTH = 2005
const CMD_USER_WRQ = 8
const CMD_DELETE_USER = 18
const CMD_REFRESHDATA = 1013

/** 72-byte user record: uid, role, password, name, card (32-bit), group, user ID (pyzk's layout). */
function userPacket({ uid, userId, name, card = 0, role = 0, password = '' }) {
  const b = Buffer.alloc(72)
  b.writeUInt16LE(uid, 0)
  b.writeUInt8(role, 2)
  b.write(password.slice(0, 8), 3, 8, 'ascii')
  b.write(name.slice(0, 24), 11, 24, 'ascii')
  b.writeUInt32LE(card >>> 0, 35)
  b.write(userId.slice(0, 24), 48, 24, 'ascii')
  return b
}

// zkteco-js sometimes throws inside its own promise executors; keep the bench running and report it
process.on('unhandledRejection', (e) => console.log(`  (library error ignored: ${e?.message ?? e})`))
process.on('uncaughtException', (e) => console.log(`  (library error ignored: ${e?.message ?? e})`))

const TEST_USER_ID = '99999'
const TEST_USER_NAME = 'SD BENCH TEST'

const { values: args } = parseArgs({
  options: {
    ip: { type: 'string' },
    port: { type: 'string', default: '4370' },
    timeout: { type: 'string', default: '10000' },
    commkey: { type: 'string' },
    realtime: { type: 'string' },
    'test-user': { type: 'boolean', default: false },
    card: { type: 'string' },
    'sync-time': { type: 'boolean', default: false },
    out: { type: 'string' },
  },
})

if (!args.ip) {
  console.error('Usage: node scripts/k50a-bench.mjs --ip <device-ip> [--port 4370] [--commkey N] [--realtime SEC] [--test-user [--card N]] [--sync-time]')
  process.exit(1)
}

const port = Number(args.port)
const timeout = Number(args.timeout)
const report = {
  startedAt: new Date().toISOString(),
  pcTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  target: { ip: args.ip, port },
  steps: {},
  findings: [],
}

const pad = (n) => String(n).padStart(2, '0')

// zkteco-js builds Dates from the device's wall-clock fields in the PC's timezone,
// so reading them back with local getters gives the exact time shown on the device.
function wallClock(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

// zkteco-js wraps errors in ZkError({ err, command, ip }), sometimes several levels deep.
function errMessage(e) {
  const commands = []
  let cur = e
  while (cur && cur.err && !(cur instanceof Error)) {
    if (cur.command) commands.push(cur.command)
    cur = cur.err
  }
  const base = cur instanceof Error ? `${cur.code ? `${cur.code} ` : ''}${cur.message}` : String(cur)
  return commands.length ? `${base} [${commands.join(' > ')}]` : base
}

async function step(name, fn, { keepValue = true } = {}) {
  const t0 = performance.now()
  try {
    const value = await fn()
    const ms = Math.round(performance.now() - t0)
    report.steps[name] = { ok: true, ms, ...(keepValue ? { value } : {}) }
    console.log(`  ✓ ${name} (${ms} ms)`)
    return value
  } catch (e) {
    const ms = Math.round(performance.now() - t0)
    report.steps[name] = { ok: false, ms, error: errMessage(e) }
    console.log(`  ✗ ${name} (${ms} ms): ${errMessage(e)}`)
    return undefined
  }
}

function finding(text) {
  report.findings.push(text)
}

/** ZKTeco comm-key scramble (same algorithm as pyzk's make_commkey). */
function makeCommKey(key, sessionId, ticks = 50) {
  const k32 = Number(key) >>> 0
  let k = 0
  for (let i = 0; i < 32; i++) {
    k = ((k << 1) | ((k32 >>> i) & 1)) >>> 0
  }
  k = (k + sessionId) >>> 0
  const b = Buffer.alloc(4)
  b.writeUInt32LE(k)
  const x = Buffer.from([b[0] ^ 0x5a, b[1] ^ 0x4b, b[2] ^ 0x53, b[3] ^ 0x4f]) // 'Z' 'K' 'S' 'O'
  const y = Buffer.alloc(4)
  y.writeUInt16LE(x.readUInt16LE(2), 0)
  y.writeUInt16LE(x.readUInt16LE(0), 2)
  const t = ticks & 0xff
  return Buffer.from([y[0] ^ t, y[1] ^ t, t, y[3] ^ t])
}

function replyCode(reply) {
  return reply && reply.length >= 2 ? reply.readUInt16LE(0) : null
}

async function openDevice(label) {
  const device = new Zkteco(args.ip, port, timeout, 5000)
  await device.createSocket()
  report.steps[`${label}.connectionType`] = { ok: true, value: device.connectionType }

  if (device.connectionType !== 'tcp') {
    finding(`Connected over ${device.connectionType}, not TCP. Most zkteco-js functions are TCP-only.`)
    return device
  }

  // createSocket() treats any reply to CMD_CONNECT as success, so re-run it and read the reply code.
  const connectReply = await device.ztcp.executeCmd(CMD_CONNECT, '')
  const code = replyCode(connectReply)
  report.steps[`${label}.connectReplyCode`] = { ok: true, value: code }

  if (code === CMD_ACK_UNAUTH) {
    // Many devices ask for auth even with Comm Key 0, so without --commkey try 0 (as pyzk does)
    const key = args.commkey ?? '0'
    const authReply = await device.ztcp.executeCmd(CMD_AUTH, makeCommKey(key, device.ztcp.sessionId))
    const authCode = replyCode(authReply)
    report.steps[`${label}.authReplyCode`] = { ok: authCode === CMD_ACK_OK, value: authCode, key: args.commkey ? 'given' : 'default 0' }
    if (authCode !== CMD_ACK_OK) {
      finding(
        args.commkey
          ? `Comm Key auth failed (reply ${authCode}). Check the key on the device.`
          : 'Device has a Comm Key other than 0. Re-run with --commkey <key> (Menu > Comm. > PC Connection).',
      )
      throw new Error('Comm Key auth failed')
    }
    if (label === 'main') {
      finding(`Device asks for Comm Key auth; key ${args.commkey ? args.commkey : '0'} works with our own CMD_AUTH (zkteco-js has none).`)
    }
  }
  return device
}

async function closeDevice(device) {
  try { await device.disconnect() } catch { /* ignore */ }
}

function analyzeUsers(users) {
  const numericIds = users.filter((u) => /^\d+$/.test(u.userId)).length
  const withCard = users.filter((u) => u.cardno > 0).length
  const maxUid = users.reduce((m, u) => Math.max(m, u.uid), 0)
  const nonAscii = users.filter((u) => /[^\x20-\x7e]/.test(u.name ?? '')).length
  return {
    count: users.length,
    maxUid,
    numericUserIds: numericIds,
    withCard,
    namesWithNonAscii: nonAscii,
    sample: users.slice(0, 5),
  }
}

function analyzeLogs(records) {
  const times = []
  const perUser = new Map()
  const seen = new Set()
  let duplicates = 0
  const types = {}
  const states = {}

  for (const r of records) {
    const wall = wallClock(new Date(r.record_time))
    times.push(wall)
    perUser.set(r.user_id, (perUser.get(r.user_id) ?? 0) + 1)
    const key = `${r.user_id}|${wall}`
    if (seen.has(key)) duplicates++
    seen.add(key)
    types[r.type] = (types[r.type] ?? 0) + 1
    states[r.state] = (states[r.state] ?? 0) + 1
  }

  const sorted = [...times].sort()
  let outOfOrder = 0
  for (let i = 1; i < times.length; i++) if (times[i] < times[i - 1]) outOfOrder++

  return {
    count: records.length,
    distinctUsers: perUser.size,
    oldest: sorted[0] ?? null,
    newest: sorted[sorted.length - 1] ?? null,
    duplicateUserTimePairs: duplicates,
    outOfOrderRecords: outOfOrder,
    verifyTypeCounts: types,
    stateCounts: states,
    sampleRaw: records.slice(0, 3),
    sampleWallClock: records.slice(-3).map((r) => ({ user_id: r.user_id, time: wallClock(new Date(r.record_time)) })),
  }
}

async function runInfo() {
  console.log('\n[1] Connect + device info')
  const device = await step('connect', () => openDevice('main'), { keepValue: false })
  if (!device) {
    if (report.findings.length === 0) finding('Could not connect. Check IP/port, that this PC is on the device LAN, and that no other software holds the connection.')
    return null
  }

  await step('serialNumber', () => device.getSerialNumber())
  await step('deviceName', () => device.getDeviceName())
  await step('deviceVersion', () => device.getDeviceVersion())
  await step('firmware', () => device.getFirmware())
  await step('platform', () => device.getPlatform())
  await step('os', () => device.getOS())
  await step('vendor', () => device.getVendor())
  await step('macAddress', () => device.getMacAddress())
  await step('info (free sizes)', () => device.getInfo())

  const deviceTime = await step('deviceTime', async () => {
    const t = await device.getTime()
    return wallClock(t)
  })
  if (deviceTime) {
    const drift = Math.round((new Date(deviceTime.replace(' ', 'T')).getTime() - Date.now()) / 1000)
    report.steps.clockDriftSeconds = { ok: true, value: drift }
    if (Math.abs(drift) > 60) finding(`Device clock is off by ${drift} s from this PC.`)
  }
  return device
}

const deviceCount = (key) => report.steps['info (free sizes)']?.value?.[key]

// zkteco-js times out (then crashes) reading an empty list, so skip the read when the device says 0
async function readUsers(device, label) {
  if (deviceCount('userCounts') === 0 && label === 'getUsers') {
    report.steps[label] = { ok: true, ms: 0, value: 'skipped: device has 0 users' }
    return []
  }
  const res = await step(label, () => device.getUsers())
  return res?.data ?? []
}

async function runUsers(device) {
  console.log('\n[2] Users')
  const users = await readUsers(device, 'getUsers')
  const analysis = analyzeUsers(users)
  report.users = analysis
  console.log(`    users=${analysis.count} maxUid=${analysis.maxUid} numericIds=${analysis.numericUserIds} withCard=${analysis.withCard}`)
  if (analysis.maxUid > 3000) finding(`Device has uid ${analysis.maxUid} > 3000; zkteco-js setUser/deleteUser reject uid > 3000.`)
  if (analysis.namesWithNonAscii > 0) finding(`${analysis.namesWithNonAscii} user names contain non-ASCII characters.`)
  return users
}

async function runLogs(device) {
  console.log('\n[3] Attendance logs (full download)')
  if (deviceCount('logCounts') === 0) {
    report.steps.getAttendances = { ok: true, ms: 0, value: 'skipped: device has 0 logs' }
    report.logs = { count: 0 }
    return
  }
  const res = await step('getAttendances', () => device.getAttendances())
  const records = res?.data ?? []
  const analysis = analyzeLogs(records)
  report.logs = analysis
  report.logs.downloadMs = report.steps.getAttendances?.ms ?? 0
  // with few logs the ~1 s fixed overhead dominates, so a per-1000 figure would be misleading
  if (records.length >= 1000) {
    report.logs.msPer1000 = Math.round((report.logs.downloadMs / records.length) * 1000)
  }
  console.log(`    logs=${analysis.count} users=${analysis.distinctUsers} oldest=${analysis.oldest} newest=${analysis.newest}`)
  if (analysis.duplicateUserTimePairs > 0) finding(`${analysis.duplicateUserTimePairs} duplicate (user, time) punches in device log.`)
}

async function runTestUser(device, users) {
  console.log('\n[4] Test user add/read/delete  [modifies device]')
  if (users.some((u) => u.userId === TEST_USER_ID)) {
    finding(`User ID ${TEST_USER_ID} already exists on device; skipped test-user.`)
    return
  }
  const usedUids = new Set(users.map((u) => u.uid))
  let uid = 3000
  while (usedUids.has(uid) && uid > 1) uid--
  const card = args.card ? Number(args.card) : 0

  // Own 72-byte user packet (pyzk layout, 32-bit card) — the same one the agent uses
  const added = await step('setUser (raw)', async () => {
    const code = replyCode(await device.ztcp.executeCmd(CMD_USER_WRQ, userPacket({ uid, userId: TEST_USER_ID, name: TEST_USER_NAME, card })))
    if (code !== CMD_ACK_OK) throw new Error(`device replied ${code}`)
    await device.ztcp.executeCmd(CMD_REFRESHDATA, '')
    return code
  })
  if (added === undefined) {
    finding('Creating a user failed; pushing users from the web will not work on this device as is.')
    return
  }

  const created = (await readUsers(device, 'getUsers (after add)')).find((u) => u.userId === TEST_USER_ID)
  report.testUser = { uid, requestedCard: card, readBack: created ?? null }
  if (!created) finding('Test user was written but not found when reading users back.')
  else if (created.name !== TEST_USER_NAME) finding(`Test user name read back as "${created.name}".`)
  else finding('Creating a user from the PC works (ID, name read back correctly).')
  if (created && card && created.cardno !== card) {
    finding(`Card number mismatch: wrote ${card}, device has ${created.cardno}.`)
  }

  if (created) {
    await step('deleteUser (raw)', async () => {
      const buf = Buffer.alloc(2)
      buf.writeUInt16LE(created.uid, 0)
      const code = replyCode(await device.ztcp.executeCmd(CMD_DELETE_USER, buf))
      if (code !== CMD_ACK_OK) throw new Error(`device replied ${code}`)
      await device.ztcp.executeCmd(CMD_REFRESHDATA, '')
      return code
    })
    const remaining = users.length === 0 ? [] : await readUsers(device, 'getUsers (after delete)')
    if (remaining.some((u) => u.userId === TEST_USER_ID)) {
      finding(`Test user ${TEST_USER_ID} still on device; remove it manually.`)
    }
  }
}

async function runSyncTime(device) {
  console.log('\n[5] Set device time to PC time  [modifies device]')
  await step('setTime', () => device.setTime(new Date()))
  const t = await step('deviceTime (after set)', async () => wallClock(await device.getTime()))
  if (t) console.log(`    device now: ${t}, pc: ${wallClock(new Date())}`)
}

async function runRealtime(seconds) {
  console.log(`\n[6] Real-time logs for ${seconds}s — punch on the device now`)
  const device = await step('connect (realtime)', () => openDevice('realtime'), { keepValue: false })
  if (!device) return
  const events = []
  await step('getRealTimeLogs', () =>
    device.getRealTimeLogs((log) => {
      const time = log.attTime instanceof Date ? wallClock(log.attTime) : String(log.attTime)
      const event = { userId: log.userId, time, receivedAt: wallClock(new Date()) }
      events.push(event)
      console.log(`    punch: user=${event.userId} time=${event.time} received=${event.receivedAt}`)
    }),
  )
  await new Promise((r) => setTimeout(r, seconds * 1000))
  report.realtime = { seconds, events }
  if (events.length === 0) finding('No real-time events received (check that someone punched during the window).')
  await closeDevice(device)
}

async function main() {
  console.log(`ZKTeco bench → ${args.ip}:${port} (PC timezone ${report.pcTimezone})`)
  if (report.pcTimezone !== 'Asia/Dhaka') {
    finding(`PC timezone is ${report.pcTimezone}; punch times are read in PC local time.`)
  }

  const device = await runInfo()
  if (device) {
    const users = await runUsers(device)
    await runLogs(device)
    if (args['test-user']) await runTestUser(device, users)
    if (args['sync-time']) await runSyncTime(device)
    await closeDevice(device)
  }

  if (args.realtime) await runRealtime(Number(args.realtime))

  report.finishedAt = new Date().toISOString()
  const out = args.out ?? `k50a-report-${Date.now()}.json`
  writeFileSync(out, JSON.stringify(report, null, 2))

  console.log('\nFindings:')
  if (report.findings.length === 0) console.log('  (none)')
  for (const f of report.findings) console.log(`  - ${f}`)
  console.log(`\nReport saved: ${out}`)
  process.exit(0)
}

main().catch((e) => {
  console.error('Bench failed:', errMessage(e))
  process.exit(1)
})
