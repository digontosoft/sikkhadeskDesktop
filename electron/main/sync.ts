import { ipcMain } from 'electron'
import { getConfig } from './config'
import Zkteco from 'zkteco-js'

const SYNC_INTERVAL_MS = 5 * 60 * 1000 // 5 minutes

function getApiUrl(): string {
  const env = process.env.ATTENDANCE_API_URL
  if (env) return env
  return getConfig().apiUrl || ''
}

let syncTimer: ReturnType<typeof setInterval> | null = null
let currentWindow: Electron.BrowserWindow | null = null

async function readDeviceAttendances(): Promise<unknown[]> {
  const { deviceIp, devicePort } = getConfig()
  if (!deviceIp) {
    throw new Error('Device IP not configured')
  }

  const port = Number(devicePort || '4370') || 4370

  // Constructor signature from zkteco-js docs:
  // new Zkteco(ip, port, timeout, password)
  // ref: `https://coding-libs.github.io/zkteco-js/`
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const device = new (Zkteco as any)(deviceIp, port, 5200, 5000)

  try {
    await device.createSocket()
    const logs = await device.getAttendances()
    await device.disconnect()
    return Array.isArray(logs) ? logs : []
  } catch (error) {
    try {
      await device.disconnect()
    } catch {
      // ignore
    }
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`Failed to read device logs: ${message}`)
  }
}

async function syncFromDevice(): Promise<{ ok: boolean; error?: string }> {
  const url = getApiUrl()
  if (!url || !url.startsWith('http')) {
    return { ok: false, error: 'API URL not configured' }
  }

  const { deviceIp, devicePort } = getConfig()

  try {
    const logs = await readDeviceAttendances()

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceIp: deviceIp || undefined,
        devicePort: devicePort ? String(devicePort) : undefined,
        deviceId: deviceIp ? `${deviceIp}:${devicePort || '4370'}` : 'local',
        syncedAt: new Date().toISOString(),
        logs,
      }),
    })

    if (!res.ok) {
      const text = await res.text()
      return { ok: false, error: `${res.status} ${text}` }
    }

    return { ok: true }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    return { ok: false, error: message }
  }
}

function startSyncInterval() {
  if (syncTimer) return
  syncTimer = setInterval(async () => {
    const result = await syncFromDevice()
    if (currentWindow && !currentWindow.isDestroyed()) {
      currentWindow.webContents.send('sync-result', {
        ok: result.ok,
        error: result.error,
        at: new Date().toISOString(),
      })
    }
  }, SYNC_INTERVAL_MS)
}

export function registerSyncHandlers(win: Electron.BrowserWindow | null) {
  currentWindow = win

  // Keep this handler for forward compatibility; syncing is now
  // based on device logs, not renderer-passed data.
  ipcMain.handle('attendance-push', () => {
    startSyncInterval()
    return { received: true }
  })

  ipcMain.handle('sync-now', async () => syncFromDevice())

  // Start background scheduler once handlers are registered
  startSyncInterval()
}

export function setSyncWindow(win: Electron.BrowserWindow | null) {
  currentWindow = win
}
