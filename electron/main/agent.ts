import { app } from 'electron'
import { EventEmitter } from 'node:events'
import os from 'node:os'
import { ApiError, apiRequest, ConfigResponse, normalizeServerUrl, PairResponse, UploadResponse } from './api'
import { DeviceConfig, DeviceInfo, isOfflineError, readInfo, readLogCount, readPunches, withDevice } from './device'
import { errorText, log } from './logger'
import { PunchQueue } from './queue'
import { clearPairing, getAgentKey, getPairing, PairingInfo, savePairing } from './store'

/**
 * The agent loop: every poll interval read each device (only when its log count changed), queue new
 * punches, upload the queue, then report health. Config (device list) is refreshed every few minutes.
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
}

export class Agent extends EventEmitter {
  private queue = new PunchQueue()
  private devices: DeviceConfig[] = []
  private deviceState = new Map<number, DeviceState>()
  private infoReadAt = new Map<number, number>()
  private fullReadAt = new Map<number, number>()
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

  /** One poll → upload → heartbeat round; concurrent calls share the running round. */
  private runCycle(): Promise<void> {
    if (!this.state.pairing || this.state.revoked) return Promise.resolve()
    if (!this.cycle) {
      this.cycle = (async () => {
        this.state.syncing = true
        this.emitState()
        try {
          for (const device of this.devices) await this.pollDevice(device)
          await this.upload()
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
        const count = await readLogCount(device)
        const unchanged = count !== null && count === this.queue.lastLogCount(cfg.id)
        const fullDue = now - (this.fullReadAt.get(cfg.id) ?? 0) > FULL_READ_MS
        st.lastNewPunches = 0
        if (!unchanged || fullDue) {
          const punches = await readPunches(device)
          st.lastNewPunches = this.queue.addFromDevice(cfg.id, cfg.sync_from, punches, count)
          this.fullReadAt.set(cfg.id, now)
          if (st.lastNewPunches > 0) log.info(`${cfg.name}: ${st.lastNewPunches} new punch(es)`)
        }
        if (st.info && count !== null) st.info.log_count = count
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

  private async heartbeat() {
    if (this.state.revoked) return
    try {
      await this.request('/heartbeat', {
        method: 'POST',
        body: {
          app_version: app.getVersion(),
          machine_name: os.hostname(),
          queue_pending: this.queue.pendingCount,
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
