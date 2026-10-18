import { app } from 'electron'
import { EventEmitter } from 'node:events'
import os from 'node:os'
import {
  ApiError,
  apiRequest,
  CommandsResponse,
  ConfigResponse,
  DeviceCommand,
  normalizeServerUrl,
  PairResponse,
  UploadResponse,
} from './api'
import {
  deleteUser,
  DeviceConfig,
  DeviceInfo,
  DeviceUser,
  isOfflineError,
  readCounts,
  readInfo,
  readPunches,
  readUsers,
  refreshData,
  syncDeviceTime,
  withDevice,
  writeUser,
} from './device'
import { errorText, log } from './logger'
import { PunchQueue } from './queue'
import { clearPairing, getAgentKey, getPairing, PairingInfo, savePairing } from './store'
import type { UpdateState } from './updater'

/**
 * The agent loop: every poll interval read each device (only when its log count changed), queue new
 * punches, upload the queue, run the web app's device commands (add / delete users), report each
 * device's user list now and then, and report health. Config (device list) is refreshed every few minutes.
 */

const CONFIG_REFRESH_MS = 5 * 60 * 1000
const INFO_REFRESH_MS = 60 * 60 * 1000
const FULL_READ_MS = 30 * 60 * 1000 // read logs even when the count looks unchanged
const UPLOAD_BATCH = 500
const DEFAULT_POLL_SECONDS = 60

export type DeviceStatus = 'unknown' | 'online' | 'offline' | 'error'

export interface DeviceState {
  id: number
  name: string
  ip: string
  status: DeviceStatus
  error: string | null
  lastReadAt: string | null
  lastNewPunches: number
  info: DeviceInfo | null
}

export interface AgentState {
  version: string
  pairing: PairingInfo | null
  revoked: boolean
  server: { ok: boolean | null; error: string | null; lastContactAt: string | null }
  devices: DeviceState[]
  queuePending: number
  lastUploadAt: string | null
  syncing: boolean
  timezone: string | null
  update: UpdateState
}

export class Agent extends EventEmitter {
  private queue = new PunchQueue()
  private devices: DeviceConfig[] = []
  private deviceState = new Map<number, DeviceState>()
  private infoReadAt = new Map<number, number>()
  private fullReadAt = new Map<number, number>()
  private usersReadAt = new Map<number, number>()
  private userSnapshots = new Map<number, DeviceUser[]>() // read, waiting to be sent to the server
  private pollTimer: NodeJS.Timeout | null = null
  private configTimer: NodeJS.Timeout | null = null
  private pollSeconds = DEFAULT_POLL_SECONDS
  private cycle: Promise<void> | null = null
  private state: AgentState = {
    version: app.getVersion(),
    pairing: null,
    revoked: false,
    server: { ok: null, error: null, lastContactAt: null },
    devices: [],
    queuePending: 0,
    lastUploadAt: null,
    syncing: false,
    timezone: null,
    update: { status: 'idle', version: null, progress: null, error: null, checkedAt: null },
  }

  getState(): AgentState {
    return {
      ...this.state,
      devices: this.devices.map((d) => this.deviceState.get(d.id)!).filter(Boolean),
      queuePending: this.queue.pendingCount,
    }
  }

  private emitState() {
    this.emit('state', this.getState())
  }

  setUpdate(update: UpdateState) {
    this.state.update = update
    this.emitState()
  }

  /** Resolves once the running round (if any) has finished. */
  whenIdle(): Promise<void> {
    return this.cycle ?? Promise.resolve()
  }

  start() {
    this.queue.load()
    this.state.pairing = getPairing()
    this.emitState()
    if (!this.state.pairing || !getAgentKey()) {
      log.info('Not paired yet')
      return
    }
    log.info(`Starting agent for ${this.state.pairing.institutionName ?? 'institution'} (${this.state.pairing.serverUrl})`)
    this.stopTimers()
    this.configTimer = setInterval(() => void this.refreshConfig(), CONFIG_REFRESH_MS)
    void this.refreshConfig().then(() => this.runCycle())
    this.schedulePoll()
  }

  private schedulePoll() {
    if (this.pollTimer) clearInterval(this.pollTimer)
    this.pollTimer = setInterval(() => void this.runCycle(), this.pollSeconds * 1000)
  }

  private stopTimers() {
    if (this.pollTimer) clearInterval(this.pollTimer)
    if (this.configTimer) clearInterval(this.configTimer)
    this.pollTimer = null
    this.configTimer = null
  }

  async pair(serverUrl: string, pairingCode: string): Promise<{ ok: boolean; error?: string }> {
    const url = normalizeServerUrl(serverUrl)
    if (!/^https?:\/\//.test(url)) return { ok: false, error: 'Server URL must start with http:// or https://' }
    try {
      const res = await apiRequest<PairResponse>(url, '/pair', {
        method: 'POST',
        body: { pairing_code: pairingCode, machine_name: os.hostname(), app_version: app.getVersion() },
      })
      const pairing: PairingInfo = {
        serverUrl: url,
        agentId: res.data.agent.id,
        agentName: res.data.agent.name,
        institutionId: res.data.institution.id,
        institutionName: res.data.institution.name,
        pairedAt: new Date().toISOString(),
      }
      savePairing(pairing, res.data.agent_key)
      this.queue.clear()
      this.state.revoked = false
      log.info(`Paired as "${pairing.agentName}" for ${pairing.institutionName}`)
      this.start()
      return { ok: true }
    } catch (error) {
      const message = error instanceof ApiError ? error.message : errorText(error)
      log.warn(`Pairing failed: ${message}`)
      return { ok: false, error: message }
    }
  }

  unpair() {
    this.stopTimers()
    clearPairing()
    this.queue.clear()
    this.devices = []
    this.deviceState.clear()
    this.state = { ...this.state, pairing: null, revoked: false, server: { ok: null, error: null, lastContactAt: null } }
    log.info('Unpaired')
    this.emitState()
  }

  async syncNow() {
    this.fullReadAt.clear() // force a full log read
    this.usersReadAt.clear() // and send fresh user lists
    await this.refreshConfig() // pick up device changes made in the web app right away
    await this.runCycle()
  }

  private request<T>(path: string, options: { method?: 'GET' | 'POST'; body?: unknown } = {}) {
    const pairing = this.state.pairing!
    return apiRequest<T>(pairing.serverUrl, path, { ...options, agentKey: getAgentKey() })
  }

  /** Server answered: remember it; 401 means the key was revoked or replaced, so stop. */
  private serverResult(error?: unknown) {
    const now = new Date().toISOString()
    if (!error) {
      this.state.server = { ok: true, error: null, lastContactAt: now }
      return
    }
    const message = error instanceof ApiError ? error.message : errorText(error)
    this.state.server = { ...this.state.server, ok: false, error: message }
    if (error instanceof ApiError && error.status === 401) {
      this.state.revoked = true
      this.stopTimers()
      log.error('Agent key was rejected (revoked or re-paired elsewhere). Pair again from the web app.')
    }
  }

  private async refreshConfig() {
    if (!this.state.pairing || this.state.revoked) return
    try {
      const res = await this.request<ConfigResponse>('/config')
      this.serverResult()
      const cfg = res.data
      this.devices = cfg.devices
      this.state.timezone = cfg.timezone
      for (const d of cfg.devices) {
        const existing = this.deviceState.get(d.id)
        this.deviceState.set(d.id, {
          id: d.id,
          name: d.name,
          ip: `${d.ip_address}:${d.port}`,
          status: existing?.status ?? 'unknown',
          error: existing?.error ?? null,
          lastReadAt: existing?.lastReadAt ?? null,
          lastNewPunches: existing?.lastNewPunches ?? 0,
          info: existing?.info ?? null,
        })
      }
      for (const id of [...this.deviceState.keys()]) {
        if (!cfg.devices.some((d) => d.id === id)) this.deviceState.delete(id)
      }
      this.queue.keepDevices(cfg.devices.map((d) => d.id))
      const poll = Math.max(15, cfg.poll_interval_seconds || DEFAULT_POLL_SECONDS)
      if (poll !== this.pollSeconds) {
        this.pollSeconds = poll
        this.schedulePoll()
      }
    } catch (error) {
      this.serverResult(error)
      log.warn(`Config refresh failed: ${errorText(error)}`)
    }
    this.emitState()
  }

  /** One poll → upload → commands → user lists → heartbeat round; concurrent calls share the running round. */
  private runCycle(): Promise<void> {
    if (!this.state.pairing || this.state.revoked) return Promise.resolve()
    if (!this.cycle) {
      this.cycle = (async () => {
        this.state.syncing = true
        this.emitState()
        try {
          for (const device of this.devices) await this.pollDevice(device)
          await this.upload()
          await this.runCommands()
          await this.uploadUserSnapshots()
          await this.heartbeat()
        } finally {
          this.state.syncing = false
          this.cycle = null
          this.emitState()
        }
      })()
    }
    return this.cycle
  }

  private async pollDevice(cfg: DeviceConfig) {
    const st = this.deviceState.get(cfg.id)
    if (!st) return
    const now = Date.now()
    try {
      await withDevice(cfg, async (device) => {
        if (!st.info || now - (this.infoReadAt.get(cfg.id) ?? 0) > INFO_REFRESH_MS) {
          st.info = await readInfo(device)
          this.infoReadAt.set(cfg.id, now)
        }
        const counts = await readCounts(device)
        const count = counts.logs
        const unchanged = count !== null && count === this.queue.lastLogCount(cfg.id)
        const fullDue = now - (this.fullReadAt.get(cfg.id) ?? 0) > FULL_READ_MS
        st.lastNewPunches = 0
        if (!unchanged || fullDue) {
          const punches = await readPunches(device, count)
          st.lastNewPunches = this.queue.addFromDevice(cfg.id, cfg.sync_from, punches, count)
          this.fullReadAt.set(cfg.id, now)
          if (st.lastNewPunches > 0) log.info(`${cfg.name}: ${st.lastNewPunches} new punch(es)`)
        }
        if (st.info) {
          if (count !== null) st.info.log_count = count
          if (counts.users !== null) st.info.user_count = counts.users
        }
        // the web app shows who is on each device; refresh that list hourly
        if (now - (this.usersReadAt.get(cfg.id) ?? 0) > INFO_REFRESH_MS) {
          this.userSnapshots.set(cfg.id, await readUsers(device, counts.users))
          this.usersReadAt.set(cfg.id, now)
        }
      })
      if (st.status !== 'online') log.info(`${cfg.name} (${cfg.ip_address}) is online`)
      st.status = 'online'
      st.error = null
      st.lastReadAt = new Date().toISOString()
    } catch (error) {
      const message = errorText(error)
      const status: DeviceStatus = isOfflineError(message) ? 'offline' : 'error'
      if (st.status !== status || st.error !== message) log.warn(`${cfg.name} (${cfg.ip_address}): ${message}`)
      st.status = status
      st.error = message
    }
    this.emitState()
  }

  private async upload() {
    while (this.queue.pendingCount > 0 && !this.state.revoked) {
      const batch = this.queue.peek(UPLOAD_BATCH)
      try {
        const res = await this.request<UploadResponse>('/punches', { method: 'POST', body: { punches: batch } })
        this.serverResult()
        for (const r of res.data.rejected) {
          log.warn(`Server rejected punch ${JSON.stringify(batch[r.index])}: ${r.reason}`)
        }
        this.queue.remove(batch)
        this.state.lastUploadAt = new Date().toISOString()
        if (res.data.accepted > 0) log.info(`Uploaded ${res.data.accepted} punch(es)`)
      } catch (error) {
        this.serverResult(error)
        log.warn(`Upload failed, will retry: ${errorText(error)}`)
        return
      } finally {
        this.emitState()
      }
    }
  }

  /**
   * Runs the web app's commands device by device. A device that cannot be reached leaves its commands
   * unanswered, so the server sends them again later.
   */
  private async runCommands() {
    if (this.state.revoked) return
    let commands: DeviceCommand[]
    try {
      commands = (await this.request<CommandsResponse>('/commands')).data
    } catch (error) {
      // older server without device commands: nothing to do
      if (!(error instanceof ApiError && error.status === 404)) log.warn(`Could not fetch device commands: ${errorText(error)}`)
      return
    }
    if (commands.length === 0) return

    const results: { id: number; ok: boolean; message?: string }[] = []
    for (const cfg of this.devices) {
      const mine = commands.filter((c) => c.device_id === cfg.id)
      if (mine.length === 0) continue
      try {
        await withDevice(cfg, async (device) => {
          const counts = await readCounts(device)
          const users = await readUsers(device, counts.users)
          const byId = new Map(users.map((u) => [u.device_user_id, u]))
          const usedUids = new Set(users.map((u) => u.uid))
          const freeUid = () => {
            let uid = 1
            while (usedUids.has(uid)) uid++
            usedUids.add(uid)
            return uid
          }
          let changed = false

          for (const c of mine) {
            try {
              const id = String(c.payload?.device_user_id ?? '')
              if (c.command === 'add_user') {
                const existing = byId.get(id)
                const user: DeviceUser = {
                  uid: existing?.uid ?? freeUid(),
                  device_user_id: id,
                  name: String(c.payload?.name ?? ''),
                  card_number: c.payload?.card_number ? String(c.payload.card_number) : null,
                }
                await writeUser(device, user)
                byId.set(id, user)
                changed = true
              } else if (c.command === 'delete_user') {
                const existing = byId.get(id)
                if (existing) {
                  await deleteUser(device, existing.uid, id)
                  byId.delete(id)
                  usedUids.delete(existing.uid)
                  changed = true
                }
              } else if (c.command === 'sync_time') {
                const drift = await syncDeviceTime(device)
                const st = this.deviceState.get(cfg.id)
                if (st?.info && drift !== null) st.info.clock_drift_seconds = drift
                log.info(`${cfg.name}: clock set from this computer (drift now ${drift ?? '?'} s)`)
              }
              results.push({ id: c.id, ok: true })
            } catch (error) {
              results.push({ id: c.id, ok: false, message: errorText(error) })
            }
          }

          if (changed) await refreshData(device)
          const after = await readCounts(device)
          this.userSnapshots.set(cfg.id, await readUsers(device, after.users))
          this.usersReadAt.set(cfg.id, Date.now())
          const st = this.deviceState.get(cfg.id)
          if (st?.info && after.users !== null) st.info.user_count = after.users // the heartbeat reports this
        })
        const ok = results.filter((r) => mine.some((c) => c.id === r.id) && r.ok).length
        log.info(`${cfg.name}: ran ${mine.length} command(s), ${ok} ok`)
      } catch (error) {
        log.warn(`${cfg.name}: commands not run, will retry: ${errorText(error)}`)
      }
    }

    if (results.length === 0) return
    try {
      await this.request('/commands/results', { method: 'POST', body: { results } })
    } catch (error) {
      log.warn(`Could not report command results: ${errorText(error)}`)
    }
  }

  private async uploadUserSnapshots() {
    for (const [deviceId, users] of [...this.userSnapshots]) {
      try {
        await this.request('/device-users', { method: 'POST', body: { device_id: deviceId, users } })
        this.userSnapshots.delete(deviceId)
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) this.userSnapshots.delete(deviceId)
        else log.warn(`Could not send the user list of device ${deviceId}: ${errorText(error)}`)
      }
    }
  }

  private async heartbeat() {
    if (this.state.revoked) return
    try {
      await this.request('/heartbeat', {
        method: 'POST',
        body: {
          app_version: app.getVersion(),
          machine_name: os.hostname(),
          queue_pending: this.queue.pendingCount,
          update: {
            status: this.state.update.status,
            version: this.state.update.version ?? undefined,
            error: this.state.update.error ?? undefined,
            checked_at: this.state.update.checkedAt ?? undefined,
          },
          devices: this.devices.map((d) => {
            const st = this.deviceState.get(d.id)
            return {
              device_id: d.id,
              status: st?.status === 'unknown' ? 'offline' : st?.status ?? 'offline',
              error: st?.error ?? undefined,
              ...(st?.info ?? {}),
            }
          }),
        },
      })
      this.serverResult()
    } catch (error) {
      this.serverResult(error)
      log.warn(`Heartbeat failed: ${errorText(error)}`)
    }
  }

  stop() {
    this.stopTimers()
  }
}
