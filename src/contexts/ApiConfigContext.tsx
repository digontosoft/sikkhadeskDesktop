import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react'

export interface AppConfig {
  apiUrl: string
  deviceIp: string
  devicePort: string
}

interface ApiConfigContextValue {
  /** API base URL (apiUrl from config, or DEFAULT_API_BASE if empty). Use for all API calls. */
  apiBaseUrl: string
  /** Full config from main process */
  config: AppConfig
  /** Update config (persists via IPC). Pass partial updates. */
  setConfig: (partial: Partial<AppConfig>) => Promise<void>
  /** Re-fetch config from main process */
  refreshConfig: () => Promise<void>
  isLoading: boolean
}

const defaultConfig: AppConfig = {
  apiUrl: '',
  deviceIp: '',
  devicePort: '4370',
}

const DEFAULT_API_BASE = 'https://demo-api.sikkhadesk.com'

const ApiConfigContext = createContext<ApiConfigContextValue | null>(null)

export function ApiConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfigState] = useState<AppConfig>(defaultConfig)
  const [isLoading, setIsLoading] = useState(true)

  const refreshConfig = useCallback(async () => {
    if (typeof window === 'undefined' || !window.ipcRenderer?.invoke) {
      setIsLoading(false)
      return
    }
    try {
      const c = (await window.ipcRenderer.invoke('get-config')) as AppConfig
      setConfigState(c ?? defaultConfig)
    } catch {
      setConfigState(defaultConfig)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const setConfig = useCallback(async (partial: Partial<AppConfig>) => {
    if (!window.ipcRenderer?.invoke) return
    const next = { ...config, ...partial }
    await window.ipcRenderer.invoke('set-config', partial)
    setConfigState(next)
  }, [config])

  useEffect(() => {
    refreshConfig()
  }, [refreshConfig])

  const apiBaseUrl = (config.apiUrl || DEFAULT_API_BASE).replace(/\/+$/, '')

  const value: ApiConfigContextValue = {
    apiBaseUrl,
    config,
    setConfig,
    refreshConfig,
    isLoading,
  }

  return (
    <ApiConfigContext.Provider value={value}>
      {children}
    </ApiConfigContext.Provider>
  )
}

export function useApiConfig(): ApiConfigContextValue {
  const ctx = useContext(ApiConfigContext)
  if (!ctx) throw new Error('useApiConfig must be used within ApiConfigProvider')
  return ctx
}
