import { app } from 'electron'
import { EventEmitter } from 'node:events'
import electronUpdater from 'electron-updater'
import { errorText, log } from './logger'

/**
 * Auto-update from the GitHub releases of this repo (publish settings in electron-builder.json).
 * The installed app checks a little after start and then every few hours, downloads a new version in
 * the background and installs it silently once the agent is between rounds, then starts again by itself.
 * Punches taken meanwhile stay on the device and are read on the next round.
 */

const { autoUpdater } = electronUpdater

const FIRST_CHECK_MS = 60 * 1000
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000
const INSTALL_GIVE_UP_MS = 2 * 60 * 1000 // still running this long after starting the installer → it failed

export type UpdateStatus = 'disabled' | 'idle' | 'checking' | 'latest' | 'downloading' | 'ready' | 'installing' | 'error'

export interface UpdateState {
  status: UpdateStatus
  /** the newer version being downloaded / installed */
  version: string | null
  progress: number | null
  error: string | null
  checkedAt: string | null
}

export class Updater extends EventEmitter {
  private state: UpdateState = { status: 'idle', version: null, progress: null, error: null, checkedAt: null }
  private timer: NodeJS.Timeout | null = null

  /** `beforeInstall` stops the agent and waits for its running round; `resume` restarts it if installing fails. */
  constructor(
    private readonly beforeInstall: () => Promise<void>,
    private readonly resume: () => void,
  ) {
    super()
  }

  getState(): UpdateState {
    return { ...this.state }
  }

  private set(patch: Partial<UpdateState>) {
    this.state = { ...this.state, ...patch }
    this.emit('state', this.getState())
  }

  start() {
    // only the installed app can update itself
    if (!app.isPackaged) {
      this.set({ status: 'disabled' })
      return
    }
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.disableWebInstaller = true
    autoUpdater.logger = { info: () => {}, warn: (m: unknown) => log.warn(`Update: ${m}`), error: () => {} } as any

    autoUpdater.on('checking-for-update', () => this.set({ status: 'checking', error: null }))
    autoUpdater.on('update-not-available', () =>
      this.set({ status: 'latest', version: null, progress: null, checkedAt: new Date().toISOString() }),
    )
    autoUpdater.on('update-available', (info) => {
      log.info(`Update ${info.version} found, downloading`)
      this.set({ status: 'downloading', version: info.version, progress: 0, checkedAt: new Date().toISOString() })
    })
    autoUpdater.on('download-progress', (p) => {
      const progress = Math.floor(p.percent)
      if (progress !== this.state.progress) this.set({ progress })
    })
    autoUpdater.on('update-downloaded', (info) => {
      log.info(`Update ${info.version} downloaded`)
      this.set({ status: 'ready', version: info.version, progress: 100 })
      void this.install()
    })
    autoUpdater.on('error', (error) => {
      if (this.state.status === 'installing') return // install() reports this itself
      log.warn(`Update check failed: ${errorText(error)}`)
      this.set({ status: 'error', error: errorText(error), progress: null, checkedAt: new Date().toISOString() })
    })

    setTimeout(() => void this.check(), FIRST_CHECK_MS)
    this.timer = setInterval(() => void this.check(), CHECK_EVERY_MS)
  }

  async check() {
    if (this.state.status === 'disabled' || this.busy()) return
    try {
      await autoUpdater.checkForUpdates()
    } catch {
      // reported through the 'error' event
    }
  }

  private busy() {
    return ['checking', 'downloading', 'ready', 'installing'].includes(this.state.status)
  }

  private async install() {
    if (this.state.status === 'installing') return
    this.set({ status: 'installing' })
    log.info(`Installing update ${this.state.version}; the agent restarts by itself`)
    await this.beforeInstall()
    try {
      autoUpdater.quitAndInstall(true, true) // silent, start again afterwards
    } catch (error) {
      this.failInstall(error)
      return
    }
    setTimeout(() => this.failInstall(new Error('the installer did not start')), INSTALL_GIVE_UP_MS).unref()
  }

  private failInstall(error: unknown) {
    log.error(`Update could not be installed: ${errorText(error)}`)
    this.set({ status: 'error', error: errorText(error), progress: null })
    this.resume()
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }
}
