import Zkteco from 'zkteco-js'
import type { DevicePunch } from './queue'

/**
 * ZKTeco access through zkteco-js (TCP 4370). Adds what the library lacks: Comm Key authentication and
 * reading punch times as the device's own wall clock.
 */

const CMD_CONNECT = 1000
const CMD_AUTH = 1102
const CMD_ACK_OK = 2000
const CMD_ACK_UNAUTH = 2005

export interface DeviceConfig {
  id: number
  name: string
  ip_address: string
  port: number
  comm_key: string | null
  sync_from: string
}

export interface DeviceInfo {
  serial_number?: string
  model?: string
  firmware_version?: string
  user_count?: number
  log_count?: number
  log_capacity?: number
  clock_drift_seconds?: number
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ZkDevice = any

const pad = (n: number) => String(n).padStart(2, '0')

/** zkteco-js builds Dates from the device's clock fields in local time, so local getters give them back. */
export function wallClock(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** ZKTeco comm-key scramble (same algorithm as pyzk's make_commkey). */
function makeCommKey(key: string, sessionId: number, ticks = 50): Buffer {
  const k32 = Number(key) >>> 0
  let k = 0
  for (let i = 0; i < 32; i++) k = ((k << 1) | ((k32 >>> i) & 1)) >>> 0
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

const replyCode = (reply: Buffer | undefined) => (reply && reply.length >= 2 ? reply.readUInt16LE(0) : null)

async function authenticate(device: ZkDevice, commKey: string | null) {
  // createSocket() accepts any reply to CMD_CONNECT; repeat it to see whether the device wants a Comm Key
  const code = replyCode(await device.ztcp.executeCmd(CMD_CONNECT, ''))
  if (code !== CMD_ACK_UNAUTH) return
  // Many devices ask for auth even with Comm Key 0, so try 0 when none is set (as pyzk does)
  const auth = replyCode(await device.ztcp.executeCmd(CMD_AUTH, makeCommKey(commKey || '0', device.ztcp.sessionId)))
  if (auth !== CMD_ACK_OK) {
    throw new Error(commKey ? 'Device rejected the Comm Key' : 'Device has a Comm Key; set it on the device in the web app')
  }
}

/** Opens a connection, runs `fn`, always disconnects. */
export async function withDevice<T>(cfg: DeviceConfig, fn: (device: ZkDevice) => Promise<T>, timeoutMs = 15000): Promise<T> {
  const device: ZkDevice = new (Zkteco as any)(cfg.ip_address, cfg.port || 4370, timeoutMs, 5000)
  try {
    await device.createSocket()
    if (device.connectionType === 'tcp') await authenticate(device, cfg.comm_key)
    return await fn(device)
  } finally {
    try {
      await device.disconnect()
    } catch {
      // already closed
    }
  }
}

async function optional<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn()
  } catch {
    return undefined
  }
}

const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\0/g, '').trim() || undefined : undefined)

export async function readInfo(device: ZkDevice): Promise<DeviceInfo> {
  const info: DeviceInfo = {
    serial_number: clean(await optional(() => device.getSerialNumber())),
    model: clean(await optional(() => device.getDeviceName())),
    firmware_version: clean(await optional(() => device.getDeviceVersion())),
  }
  const sizes: any = await optional(() => device.getInfo())
  if (sizes) {
    info.user_count = sizes.userCounts
    info.log_count = sizes.logCounts
    info.log_capacity = sizes.logCapacity
  }
  const time: Date | undefined = await optional(() => device.getTime())
  if (time instanceof Date && !Number.isNaN(time.getTime())) {
    info.clock_drift_seconds = Math.round((time.getTime() - Date.now()) / 1000)
  }
  return info
}

/** Users and punches stored on the device (null if the device does not say). */
export async function readCounts(device: ZkDevice): Promise<{ users: number | null; logs: number | null }> {
  const sizes: any = await optional(() => device.getInfo())
  return {
    users: typeof sizes?.userCounts === 'number' ? sizes.userCounts : null,
    logs: typeof sizes?.logCounts === 'number' ? sizes.logCounts : null,
  }
}

// zkteco-js times out (and leaves the connection broken) when asked for an empty list,
// so lists the device reports as empty are never requested.

export async function readPunches(device: ZkDevice, logCount: number | null): Promise<DevicePunch[]> {
  if (logCount === 0) return []
  const res = await device.getAttendances()
  const records: any[] = Array.isArray(res) ? res : res?.data ?? []
  const punches: DevicePunch[] = []
  for (const r of records) {
    const userId = String(r.user_id ?? '').replace(/\0/g, '').trim()
    const time = new Date(r.record_time)
    if (!userId || Number.isNaN(time.getTime())) continue
    punches.push({
      device_user_id: userId,
      punch_time: wallClock(time),
      verify_type: Number.isInteger(r.type) ? r.type : null,
      punch_state: Number.isInteger(r.state) ? r.state : null,
    })
  }
  return punches
}

export interface DeviceUser {
  uid: number // the device's own slot number
  device_user_id: string // the ID typed / shown on the device (our mapping key)
  name: string
  card_number: string | null
}

export async function readUsers(device: ZkDevice, userCount: number | null): Promise<DeviceUser[]> {
  if (userCount === 0) return []
  const res = await device.getUsers()
  const list: any[] = Array.isArray(res) ? res : res?.data ?? []
  return list
    .map((u) => ({
      uid: Number(u.uid),
      device_user_id: String(u.userId ?? '').replace(/\0/g, '').trim(),
      name: String(u.name ?? '').replace(/\0/g, '').trim(),
      card_number: u.cardno ? String(u.cardno) : null,
    }))
    .filter((u) => u.device_user_id && Number.isInteger(u.uid))
}

const CMD_USER_WRQ = 8
const CMD_DELETE_USER = 18
const CMD_REFRESHDATA = 1013

/** 72-byte user record (pyzk's layout): zkteco-js writes the card number as 16 bit and caps uid at 3000. */
function userPacket(u: { uid: number; device_user_id: string; name: string; card_number: string | null }): Buffer {
  const b = Buffer.alloc(72)
  b.writeUInt16LE(u.uid, 0)
  b.writeUInt8(0, 2) // role: normal user
  b.write(u.name.replace(/[^\x20-\x7E]/g, '').slice(0, 24), 11, 24, 'ascii')
  b.writeUInt32LE(Number(u.card_number || 0) >>> 0, 35)
  b.write(u.device_user_id.slice(0, 24), 48, 24, 'ascii')
  return b
}

async function expectOk(device: ZkDevice, command: number, data: Buffer | string, what: string) {
  const code = replyCode(await device.ztcp.executeCmd(command, data))
  if (code !== CMD_ACK_OK) throw new Error(`${what}: device replied ${code}`)
}

/** Creates or updates (same uid) a user. Fingerprints are enrolled on the device afterwards. */
export async function writeUser(device: ZkDevice, user: { uid: number; device_user_id: string; name: string; card_number: string | null }) {
  await expectOk(device, CMD_USER_WRQ, userPacket(user), `Add user ${user.device_user_id}`)
}

export async function deleteUser(device: ZkDevice, uid: number, deviceUserId: string) {
  const buf = Buffer.alloc(2)
  buf.writeUInt16LE(uid, 0)
  await expectOk(device, CMD_DELETE_USER, buf, `Delete user ${deviceUserId}`)
}

/** Sets the device clock to this computer's clock; returns the drift left afterwards (seconds). */
export async function syncDeviceTime(device: ZkDevice): Promise<number | null> {
  await device.setTime(new Date())
  const time: Date | undefined = await optional(() => device.getTime())
  return time instanceof Date && !Number.isNaN(time.getTime()) ? Math.round((time.getTime() - Date.now()) / 1000) : null
}

/** Makes the device apply user changes. */
export async function refreshData(device: ZkDevice) {
  await optional(() => device.ztcp.executeCmd(CMD_REFRESHDATA, ''))
}

/** Network-level failures mean the device is offline; anything else is an error worth showing. */
export function isOfflineError(message: string): boolean {
  return /ETIMEDOUT|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ECONNRESET|TIMEOUT/i.test(message)
}
