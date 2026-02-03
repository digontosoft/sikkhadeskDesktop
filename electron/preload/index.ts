import { ipcRenderer, contextBridge } from 'electron'

contextBridge.exposeInMainWorld('ipcRenderer', {
  on: (...args: Parameters<typeof ipcRenderer.on>) => ipcRenderer.on(...args),
  off: (...args: Parameters<typeof ipcRenderer.off>) => ipcRenderer.off(...args),
  send: (...args: Parameters<typeof ipcRenderer.send>) => ipcRenderer.send(...args),
  invoke: (...args: Parameters<typeof ipcRenderer.invoke>) => ipcRenderer.invoke(...args),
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
