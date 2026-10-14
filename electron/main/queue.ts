import { app } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { writeJsonAtomic } from './store'

/**
 * Punches read from the devices wait here (userData/queue.json) until the server confirms them, so nothing
 * is lost while the internet or the server is down.
 *
 * Per device we keep a watermark (latest punch time queued) and the punches near it. Each read queues only
 * punches newer than (watermark − overlap) that were not seen before; the overlap catches punches the
 * device stores slightly out of order. Re-sent punches are harmless: the server ignores duplicates.
 */

const OVERLAP_MINUTES = 10

export interface DevicePunch {
  device_user_id: string
  punch_time: string // YYYY-MM-DD HH:mm:ss (device wall clock)
  verify_type: number | null
  punch_state: number | null
}

export interface QueuedPunch extends DevicePunch {
  device_id: number
  capture: 'pull' | 'realtime'
}

interface DeviceCursor {
  syncFrom: string
  watermark: string
  recent: string[]
  lastLogCount: number | null
}

interface QueueFile {
  pending: QueuedPunch[]
  cursors: Record<string, DeviceCursor>
}

const key = (p: { device_user_id: string; punch_time: string }) => `${p.device_user_id}|${p.punch_time}`

export function minusMinutes(wallClock: string, minutes: number): string {
  const d = new Date(`${wallClock.replace(' ', 'T')}Z`)
  d.setUTCMinutes(d.getUTCMinutes() - minutes)
  return d.toISOString().slice(0, 19).replace('T', ' ')
}

export class PunchQueue {
  private data: QueueFile = { pending: [], cursors: {} }

  private file(): string {
    return path.join(app.getPath('userData'), 'queue.json')
  }

  load() {
    try {
      if (existsSync(this.file())) {
        const parsed = JSON.parse(readFileSync(this.file(), 'utf-8')) as QueueFile
        this.data = { pending: parsed.pending ?? [], cursors: parsed.cursors ?? {} }
      }
    } catch {
      this.data = { pending: [], cursors: {} }
    }
  }

  private save() {
    writeJsonAtomic(this.file(), this.data)
  }

  get pendingCount(): number {
    return this.data.pending.length
  }

  private cursor(deviceId: number, syncFrom: string): DeviceCursor {
    const start = `${syncFrom} 00:00:00`
    const existing = this.data.cursors[deviceId]
    // sync start moved earlier on the server: read the older punches again
    if (!existing || syncFrom < existing.syncFrom) {
      return { syncFrom, watermark: start, recent: [], lastLogCount: null }
    }
    return { ...existing, syncFrom }
  }

  /** Last log count seen on the device; an unchanged count means no new punches (skip the download). */
  lastLogCount(deviceId: number): number | null {
    return this.data.cursors[deviceId]?.lastLogCount ?? null
  }

  /** Queues the new punches of one device read. Returns how many were new. */
  addFromDevice(deviceId: number, syncFrom: string, records: DevicePunch[], logCount: number | null): number {
    const cursor = this.cursor(deviceId, syncFrom)
    const start = `${syncFrom} 00:00:00`
    const back = minusMinutes(cursor.watermark, OVERLAP_MINUTES)
    const floor = back > start ? back : start
    const seen = new Set([...cursor.recent, ...this.data.pending.filter((p) => p.device_id === deviceId).map(key)])

    const fresh = records.filter((r) => r.punch_time >= floor && !seen.has(key(r)))
    for (const r of fresh) {
      this.data.pending.push({ ...r, device_id: deviceId, capture: 'pull' })
      seen.add(key(r))
    }

    const watermark = fresh.reduce((max, r) => (r.punch_time > max ? r.punch_time : max), cursor.watermark)
    const keepFrom = minusMinutes(watermark, OVERLAP_MINUTES)
    this.data.cursors[deviceId] = {
      syncFrom,
      watermark,
      recent: records.filter((r) => r.punch_time >= keepFrom).map(key),
      lastLogCount: logCount,
    }
    this.save()
    return fresh.length
  }

  peek(limit: number): QueuedPunch[] {
    return this.data.pending.slice(0, limit)
  }

  /** Drops punches the server accepted, already had, or rejected for good. */
  remove(sent: QueuedPunch[]) {
    const done = new Set(sent.map((p) => `${p.device_id}|${key(p)}`))
    this.data.pending = this.data.pending.filter((p) => !done.has(`${p.device_id}|${key(p)}`))
    this.save()
  }

  /** Devices no longer assigned to this agent: forget their cursors and queued punches. */
  keepDevices(deviceIds: number[]) {
    const keep = new Set(deviceIds.map(String))
    let changed = false
    for (const id of Object.keys(this.data.cursors)) {
      if (!keep.has(id)) {
        delete this.data.cursors[id]
        changed = true
      }
    }
    const before = this.data.pending.length
    this.data.pending = this.data.pending.filter((p) => keep.has(String(p.device_id)))
    if (changed || before !== this.data.pending.length) this.save()
  }

  clear() {
    this.data = { pending: [], cursors: {} }
    this.save()
  }
}
