/// <reference types="vite/client" />

interface Window {
  // exposed in electron/preload/index.ts
  agent: {
    getState: () => Promise<import('../electron/main/agent').AgentState>
    getLogs: () => Promise<import('../electron/main/logger').LogLine[]>
    pair: (serverUrl: string, pairingCode: string) => Promise<{ ok: boolean; error?: string }>
    unpair: () => Promise<void>
    syncNow: () => Promise<void>
    openLogs: () => Promise<void>
    checkUpdate: () => Promise<void>
    onState: (fn: (state: import('../electron/main/agent').AgentState) => void) => () => void
    onLog: (fn: (line: import('../electron/main/logger').LogLine) => void) => () => void
  }
}
