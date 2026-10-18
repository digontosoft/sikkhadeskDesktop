import { ipcRenderer, contextBridge, IpcRendererEvent } from 'electron'

// Only the agent's own calls are exposed to the page
contextBridge.exposeInMainWorld('agent', {
  getState: () => ipcRenderer.invoke('agent:get-state'),
  getLogs: () => ipcRenderer.invoke('agent:get-logs'),
  pair: (serverUrl: string, pairingCode: string) => ipcRenderer.invoke('agent:pair', { serverUrl, pairingCode }),
  unpair: () => ipcRenderer.invoke('agent:unpair'),
  syncNow: () => ipcRenderer.invoke('agent:sync-now'),
  openLogs: () => ipcRenderer.invoke('agent:open-logs'),
  checkUpdate: () => ipcRenderer.invoke('agent:check-update'),
  onState: (fn: (state: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, state: unknown) => fn(state)
    ipcRenderer.on('agent:state', handler)
    return () => ipcRenderer.off('agent:state', handler)
  },
  onLog: (fn: (line: unknown) => void) => {
    const handler = (_event: IpcRendererEvent, line: unknown) => fn(line)
    ipcRenderer.on('agent:log', handler)
    return () => ipcRenderer.off('agent:log', handler)
  },
})

function domReady(state: DocumentReadyState[] = ['complete', 'interactive']) {
  return new Promise<void>(resolve => {
    if (state.includes(document.readyState)) resolve()
    else document.addEventListener('readystatechange', () => {
      if (state.includes(document.readyState)) resolve()
    })
  })
}

const loading = (() => {
  const wrap = document.createElement('div')
  wrap.className = 'app-loading-wrap'
  wrap.innerHTML = '<div class="app-loading-spinner"></div>'
  const style = document.createElement('style')
  style.textContent = `
    .app-loading-wrap { position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#0f172a;z-index:9999; }
    .app-loading-spinner { width:40px;height:40px;border:3px solid #334155;border-top-color:#6366f1;border-radius:50%;animation:spin .8s linear infinite; }
    @keyframes spin { to { transform:rotate(360deg); } }
  `
  return {
    show() {
      document.head.appendChild(style)
      document.body.appendChild(wrap)
    },
    hide() {
      style.remove()
      wrap.remove()
    },
  }
})()

domReady().then(loading.show)
window.onmessage = (e: MessageEvent) => e.data?.payload === 'removeLoading' && loading.hide()
setTimeout(loading.hide, 3000)
