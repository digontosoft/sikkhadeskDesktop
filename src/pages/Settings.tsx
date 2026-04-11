import { useState, useEffect } from 'react'
import { Settings as SettingsIcon, Save } from 'lucide-react'
import { useApiConfig } from '@/contexts/ApiConfigContext'

export function Settings() {
  const { config, setConfig } = useApiConfig()
  const [localConfig, setLocalConfig] = useState(config)

  useEffect(() => {
    setLocalConfig(config)
  }, [config])
  const [saved, setSaved] = useState(false)

  const handleSave = async () => {
    await setConfig(localConfig)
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
            Server API Base URL
          </label>
          <input
            type="url"
            value={localConfig.apiUrl}
            onChange={(e) => setLocalConfig((c) => ({ ...c, apiUrl: e.target.value }))}
            placeholder="https://your-server.com"
            className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-white placeholder-gray-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <p className="mt-1 text-xs text-gray-500">
            Base URL of your backend — used for login, students, attendance sync, and all API calls
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1.5">
            Device IP
          </label>
          <input
            type="text"
            value={localConfig.deviceIp}
            onChange={(e) => setLocalConfig((c) => ({ ...c, deviceIp: e.target.value }))}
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
            value={localConfig.devicePort}
            onChange={(e) => setLocalConfig((c) => ({ ...c, devicePort: e.target.value }))}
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
