import { useState, useEffect } from 'react'
import { Users, ClipboardCheck, BarChart3, Settings, Cloud, CloudOff, RefreshCw } from 'lucide-react'
import { StudentList } from './StudentList'
import { TakeAttendance } from './TakeAttendance'
import { Report } from './Report'
import { Settings as SettingsPage } from './Settings'
import type { Student, AttendanceRecord } from '@/types/attendance'

export type DashboardTab = 'students' | 'attendance' | 'report' | 'settings'

interface DashboardProps {
  tab: DashboardTab
  onTabChange: (tab: DashboardTab) => void
  students: Student[]
  attendance: AttendanceRecord[]
  onAttendanceUpdate: (records: AttendanceRecord[]) => void
}

const nav = [
  { id: 'students' as const, label: 'Student List', icon: Users },
  { id: 'attendance' as const, label: 'Take Attendance', icon: ClipboardCheck },
  { id: 'report' as const, label: 'Report', icon: BarChart3 },
  { id: 'settings' as const, label: 'Settings', icon: Settings },
]

export function Dashboard({
  tab,
  onTabChange,
  students,
  attendance,
  onAttendanceUpdate,
}: DashboardProps) {
  const [lastSync, setLastSync] = useState<{ at: string; ok: boolean; error?: string } | null>(null)
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.ipcRenderer?.on) return
    const handler = (_: unknown, data: { at: string; ok: boolean; error?: string }) => {
      setLastSync({ at: data.at, ok: data.ok, error: data.error })
    }
    window.ipcRenderer.on('sync-result', handler)
    return () => { window.ipcRenderer?.off('sync-result', handler) }
  }, [])

  const handleSyncNow = async () => {
    if (!window.ipcRenderer?.invoke) return
    setSyncing(true)
    try {
      const result = await window.ipcRenderer.invoke('sync-now') as { ok: boolean; error?: string }
      setLastSync({ at: new Date().toISOString(), ok: result.ok, error: result.error })
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-gray-950 text-gray-100">
      <aside className="w-56 bg-gray-900 border-r border-gray-800 flex flex-col">
        <div className="p-4 border-b border-gray-800">
          <h1 className="text-lg font-semibold text-white">Attendance</h1>
          <p className="text-xs text-gray-500">Dashboard</p>
        </div>
        <nav className="flex-1 p-2">
          {nav.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => onTabChange(id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm font-medium transition-colors ${
                tab === id
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              {label}
            </button>
          ))}
        </nav>
        <div className="p-2 border-t border-gray-800 space-y-1">
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-gray-800 text-gray-300 text-xs font-medium hover:bg-gray-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing…' : 'Sync now'}
          </button>
          {lastSync && (
            <div className="flex items-center gap-1.5 px-2 py-1 text-xs text-gray-500">
              {lastSync.ok ? <Cloud className="w-3.5 h-3.5 text-emerald-500" /> : <CloudOff className="w-3.5 h-3.5 text-red-500" />}
              <span title={lastSync.error}>
                {lastSync.ok ? 'Synced' : 'Sync failed'} {new Date(lastSync.at).toLocaleTimeString()}
              </span>
            </div>
          )}
        </div>
      </aside>
      <main className="flex-1 overflow-auto">
        {tab === 'students' && <StudentList students={students} />}
        {tab === 'attendance' && (
          <TakeAttendance
            students={students}
            attendance={attendance}
            onSave={onAttendanceUpdate}
          />
        )}
        {tab === 'report' && (
          <Report students={students} attendance={attendance} />
        )}
        {tab === 'settings' && <SettingsPage />}
      </main>
    </div>
  )
}
