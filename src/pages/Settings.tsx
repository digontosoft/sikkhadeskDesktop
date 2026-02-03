import { useState, useEffect } from 'react'
import { Settings as SettingsIcon, Save } from 'lucide-react'

interface Config {
  apiUrl: string
  deviceIp: string
  devicePort: string
}

export function Settings() {
  const [config, setConfig] = useState<Config>({ apiUrl: '', deviceIp: '', devicePort: '4370' })
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined' && window.ipcRenderer?.invoke) {
      window.ipcRenderer.invoke('get-config').then((c: Config) => setConfig(c))
    }
  }, [])

  const handleSave = async () => {
    if (!window.ipcRenderer?.invoke) return
    await window.ipcRenderer.invoke('set-config', config)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="p-6">
      <div className="flex items-center gap-2 mb-6">
        <SettingsIcon className="w-8 h-8 text-indigo-400" />
        <h2 className="text-2xl font-bold text-white">Settings</h2>
      </div>

      <div className="max-w-lg space-y-4 rounded-xl border border-gray-800 bg-gray-900/50 p-6">
        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1.5">
            Server API URL
          </label>
          <input
            type="url"
            value={config.apiUrl}
            onChange={(e) => setConfig((c) => ({ ...c, apiUrl: e.target.value }))}
            placeholder="https://your-server.com/api/attendance/sync"
            className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-white placeholder-gray-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1.5">
            Device IP
          </label>
          <input
            type="text"
            value={config.deviceIp}
            onChange={(e) => setConfig((c) => ({ ...c, deviceIp: e.target.value }))}
            placeholder="192.168.1.100"
            className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-white placeholder-gray-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <p className="mt-1 text-xs text-gray-500">
            e.g. ZKTeco / biometric device IP on your network
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1.5">
            Device Port
          </label>
          <input
            type="text"
            value={config.devicePort}
            onChange={(e) => setConfig((c) => ({ ...c, devicePort: e.target.value }))}
            placeholder="4370"
            className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-white placeholder-gray-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <p className="mt-1 text-xs text-gray-500">
            Default 4370 for ZKTeco devices
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          <Save className="w-4 h-4" />
          {saved ? 'Saved' : 'Save'}
        </button>
      </div>
    </div>
  )
}
