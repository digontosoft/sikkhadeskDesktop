import { app, BrowserWindow, ipcMain, Menu, nativeImage, shell, Tray } from 'electron'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'
import { Agent } from './agent'
import { log } from './logger'
import { Updater } from './updater'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.APP_ROOT = path.join(__dirname, '../..')
export const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')
export const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public')
  : RENDERER_DIST

if (os.release().startsWith('6.1')) app.disableHardwareAcceleration()
if (process.platform === 'win32') app.setAppUserModelId(app.getName())

if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

const startHidden = process.argv.includes('--hidden')
const preload = path.join(__dirname, '../preload/index.mjs')
const indexHtml = path.join(RENDERER_DIST, 'index.html')
const iconPath = path.join(process.env.VITE_PUBLIC!, 'favicon.ico')

// zkteco-js can throw from inside its own socket callbacks (e.g. after a device timeout); log it and keep
// the agent running — the next round opens a fresh connection.
process.on('unhandledRejection', (reason) => log.error(`Unhandled error: ${(reason as Error)?.message ?? reason}`))
process.on('uncaughtException', (error) => log.error(`Unexpected error: ${error.message}`))

const agent = new Agent()
const updater = new Updater(
  async () => {
    agent.stop()
    await agent.whenIdle()
    quitting = true // let the windows close for the installer
  },
  () => {
    quitting = false
    agent.start()
  },
)
let win: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false

function createWindow(show: boolean) {
  win = new BrowserWindow({
    title: 'SikkhaDesk Attendance',
    icon: iconPath,
    width: 900,
    height: 680,
    show,
    webPreferences: { preload },
  })
  win.removeMenu()

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL)
    win.webContents.openDevTools()
  } else {
    win.loadFile(indexHtml)
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https:')) shell.openExternal(url)
    return { action: 'deny' }
  })

  // Closing the window keeps the agent running in the tray
  win.on('close', (event) => {
    if (!quitting) {
      event.preventDefault()
      win?.hide()
    }
  })
}

function showWindow() {
  if (!win) createWindow(true)
  if (win!.isMinimized()) win!.restore()
  win!.show()
  win!.focus()
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(iconPath))
  tray.setToolTip('SikkhaDesk Attendance')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open', click: showWindow },
      { label: 'Sync now', click: () => void agent.syncNow() },
      { label: 'Check for updates', click: () => void updater.check(), visible: app.isPackaged },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          quitting = true
          app.quit()
        },
      },
    ]),
  )
  tray.on('double-click', showWindow)
}

/** Start with Windows (hidden, in the tray) once paired; only for the installed app. */
function setAutoStart(enabled: boolean) {
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: enabled, args: ['--hidden'] })
}

function send(channel: string, payload: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

app.whenReady().then(() => {
  ipcMain.handle('agent:get-state', () => agent.getState())
  ipcMain.handle('agent:get-logs', () => log.recent())
  ipcMain.handle('agent:pair', async (_event, { serverUrl, pairingCode }: { serverUrl: string; pairingCode: string }) => {
    const result = await agent.pair(serverUrl, pairingCode)
    if (result.ok) setAutoStart(true)
    return result
  })
  ipcMain.handle('agent:unpair', () => {
    agent.unpair()
    setAutoStart(false)
  })
  ipcMain.handle('agent:sync-now', () => agent.syncNow())
  ipcMain.handle('agent:open-logs', () => shell.showItemInFolder(log.file()))
  ipcMain.handle('agent:check-update', () => updater.check())

  agent.on('state', (state) => send('agent:state', state))
  updater.on('state', (state) => agent.setUpdate(state))
  log.onLine((line) => send('agent:log', line))

  log.info(`SikkhaDesk Attendance v${app.getVersion()} started`)
  createTray()
  agent.start()
  updater.start()
  // Unpaired: always show the window so someone can enter the pairing code
  createWindow(!startHidden || !agent.getState().pairing)
})

app.on('before-quit', () => {
  quitting = true
  agent.stop()
  updater.stop()
})

// Keep running in the tray when the window is hidden/closed
app.on('window-all-closed', () => {})

app.on('second-instance', showWindow)

app.on('activate', showWindow)
