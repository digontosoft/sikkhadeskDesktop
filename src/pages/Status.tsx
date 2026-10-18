import { useEffect, useState } from 'react'
import { Cloud, CloudOff, FolderOpen, Loader2, LogOut, MonitorSmartphone, RefreshCw } from 'lucide-react'
import type { AgentState, DeviceState } from '../../electron/main/agent'
import type { UpdateState } from '../../electron/main/updater'
import type { LogLine } from '../../electron/main/logger'

function ago(iso: string | null): string {
  if (!iso) return 'never'
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(iso).toLocaleString()
}

const STATUS_STYLE: Record<DeviceState['status'], string> = {
  online: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  offline: 'bg-red-500/10 text-red-400 border-red-500/20',
  error: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  unknown: 'bg-gray-500/10 text-gray-400 border-gray-500/20',
}

function updateText(u: UpdateState): string | null {
  switch (u.status) {
    case 'checking':
      return 'Checking for updates…'
    case 'latest':
      return 'Up to date'
    case 'downloading':
      return `Downloading update ${u.version} (${u.progress ?? 0}%)`
    case 'ready':
    case 'installing':
      return `Installing update ${u.version}, restarting…`
    case 'error':
      return 'Update check failed'
    default:
      return null
  }
}

function UpdateLine({ update }: { update: UpdateState }) {
  const text = updateText(update)
  if (!text) return null
  const canCheck = update.status === 'latest' || update.status === 'error'
  return (
    <p className={`text-xs ${update.status === 'error' ? 'text-amber-400' : 'text-gray-500'}`} title={update.error ?? undefined}>
      {text}
      {canCheck && (
        <button type="button" onClick={() => void window.agent.checkUpdate()} className="ml-2 text-indigo-400 hover:underline">
          Check again
        </button>
      )}
    </p>
  )
}

function DeviceCard({ device }: { device: DeviceState }) {
  const info = device.info
  const drift = info?.clock_drift_seconds
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <MonitorSmartphone className="w-5 h-5 text-indigo-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-white font-medium truncate">{device.name}</p>
            <p className="text-xs text-gray-500 font-mono">{device.ip}</p>
          </div>
        </div>
        <span className={`px-2 py-0.5 rounded-md border text-xs font-medium capitalize ${STATUS_STYLE[device.status]}`}>
          {device.status}
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
        <dt className="text-gray-500">Last read</dt>
        <dd className="text-gray-300">{ago(device.lastReadAt)}</dd>
        <dt className="text-gray-500">Serial no.</dt>
        <dd className="text-gray-300 font-mono">{info?.serial_number ?? '—'}</dd>
        <dt className="text-gray-500">Users / logs</dt>
        <dd className="text-gray-300">
          {info?.user_count ?? '—'} / {info?.log_count ?? '—'}
        </dd>
      </dl>

      {drift != null && Math.abs(drift) > 60 && (
        <p className="mt-2 text-xs text-amber-400">Device clock is off by {Math.round(drift / 60)} min — fix the time on the device.</p>
      )}
      {device.error && <p className="mt-2 text-xs text-red-400 break-words">{device.error}</p>}
    </div>
  )
}

export function Status({ state }: { state: AgentState }) {
  const [logs, setLogs] = useState<LogLine[]>([])
  const pairing = state.pairing!

  useEffect(() => {
    window.agent.getLogs().then(setLogs)
    return window.agent.onLog((line) => setLogs((prev) => [...prev.slice(-199), line]))
  }, [])

  const handleUnpair = async () => {
    if (confirm('Disconnect this computer? Attendance will stop syncing until it is paired again.')) {
      await window.agent.unpair()
    }
  }

  const serverOk = state.server.ok !== false

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-white">{pairing.institutionName ?? 'SikkhaDesk Attendance'}</h1>
          <p className="text-sm text-gray-500">
            {pairing.agentName} · {pairing.serverUrl} · v{state.version}
          </p>
          <UpdateLine update={state.update} />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void window.agent.syncNow()}
            disabled={state.syncing}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {state.syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            {state.syncing ? 'Syncing…' : 'Sync now'}
          </button>
          <button
            type="button"
            onClick={() => void window.agent.openLogs()}
            className="flex items-center gap-2 rounded-lg bg-gray-800 px-3 py-2 text-sm text-gray-300 hover:bg-gray-700"
            title="Open log folder"
          >
            <FolderOpen className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleUnpair}
            className="flex items-center gap-2 rounded-lg bg-gray-800 px-3 py-2 text-sm text-gray-400 hover:bg-gray-700 hover:text-red-400"
            title="Disconnect"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 mb-6">
        <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-4 flex items-center gap-3">
          {serverOk ? <Cloud className="w-6 h-6 text-emerald-400" /> : <CloudOff className="w-6 h-6 text-red-400" />}
          <div className="min-w-0">
            <p className="text-sm text-white">{serverOk ? 'Server connected' : 'Server not reachable'}</p>
            <p className="text-xs text-gray-500 truncate">
              {serverOk ? `Last contact ${ago(state.server.lastContactAt)}` : state.server.error}
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-4">
          <p className="text-sm text-white">
            {state.queuePending > 0 ? `${state.queuePending} punch(es) waiting to upload` : 'All punches uploaded'}
          </p>
          <p className="text-xs text-gray-500">Last upload {ago(state.lastUploadAt)}</p>
        </div>
      </section>

      <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Devices</h2>
      {state.devices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-700 p-6 text-sm text-gray-400 mb-6">
          No device is assigned to this computer yet. In the web app, open Attendance → Devices, add the device and
          choose “{pairing.agentName}”.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 mb-6">
          {state.devices.map((d) => (
            <DeviceCard key={d.id} device={d} />
          ))}
        </div>
      )}

      <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Activity</h2>
      <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-3 h-56 overflow-auto font-mono text-xs space-y-0.5">
        {logs.length === 0 && <p className="text-gray-500">No activity yet</p>}
        {[...logs].reverse().map((l, i) => (
          <p key={`${l.at}-${i}`} className={l.level === 'error' ? 'text-red-400' : l.level === 'warn' ? 'text-amber-400' : 'text-gray-400'}>
            <span className="text-gray-600">{new Date(l.at).toLocaleTimeString()}</span> {l.message}
          </p>
        ))}
      </div>
    </div>
  )
}
