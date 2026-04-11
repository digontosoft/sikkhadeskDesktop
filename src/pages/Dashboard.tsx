import { useState, useEffect, useRef } from 'react'
import { Users, Settings, CalendarDays, Cloud, CloudOff, RefreshCw, LogOut, PanelLeftClose, Menu, Bell, UserCircle } from 'lucide-react'
import { getStoredAuth } from '@/lib/auth'
import { StudentList } from './StudentList'
import { AttendanceList } from './AttendanceList'
import { Settings as SettingsPage } from './Settings'
import type { Student } from '@/types/attendance'

export type DashboardTab = 'students' | 'attendance' | 'settings'

interface DashboardProps {
  tab: DashboardTab
  onTabChange: (tab: DashboardTab) => void
  students: Student[]
  studentsLoading?: boolean
  onStudentsChange: (students: Student[]) => void
  onLogout?: () => void
}

const nav = [
  { id: 'students' as const, label: 'Student List', icon: Users },
  { id: 'attendance' as const, label: 'Attendance', icon: CalendarDays },
  { id: 'settings' as const, label: 'Settings', icon: Settings },
]

export function Dashboard({
  tab,
  onTabChange,
  students,
  studentsLoading,
  onStudentsChange,
  onLogout,
}: DashboardProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [lastSync, setLastSync] = useState<{ at: string; ok: boolean; error?: string; synced?: number } | null>(null)
  const [syncing, setSyncing] = useState(false)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const auth = getStoredAuth()

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false)
      }
    }
    if (profileMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [profileMenuOpen])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.ipcRenderer?.on) return
    const handler = (_: unknown, data: { at: string; ok: boolean; error?: string; synced?: number }) => {
      setLastSync({ at: data.at, ok: data.ok, error: data.error, synced: data.synced })
    }
    window.ipcRenderer.on('sync-result', handler)
    return () => { window.ipcRenderer?.off('sync-result', handler) }
  }, [])

  const handleSyncNow = async () => {
    if (!window.ipcRenderer?.invoke) return
    setSyncing(true)
    try {
      const result = await window.ipcRenderer.invoke('sync-now') as { ok: boolean; error?: string; synced?: number }
      setLastSync({ at: new Date().toISOString(), ok: result.ok, error: result.error, synced: result.synced })
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-gray-950 text-gray-100">
      <aside
        className={`fixed left-0 top-0 bottom-0 z-20 flex flex-col bg-gray-900 border-r border-gray-800 transition-[width] duration-200 ease-out overflow-hidden ${
          sidebarOpen ? 'w-56' : 'w-14'
        }`}
      >
        <div className="flex items-center gap-2 p-2 border-b border-gray-800 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((o) => !o)}
            className="flex items-center justify-center w-10 h-10 rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white shrink-0"
            title={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          >
            {sidebarOpen ? <PanelLeftClose className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          {sidebarOpen && (
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-white truncate">Attendance</h1>
              <p className="text-xs text-gray-500">Dashboard</p>
            </div>
          )}
        </div>
        {sidebarOpen && (
          <>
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
                    {lastSync.ok
                      ? `Synced${lastSync.synced != null ? ` ${lastSync.synced}` : ''}`
                      : 'Sync failed'
                    } {new Date(lastSync.at).toLocaleTimeString()}
                  </span>
                </div>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-gray-800 text-gray-400 text-xs font-medium hover:bg-gray-700 hover:text-red-400"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Log out
                </button>
              )}
            </div>
          </>
        )}
      </aside>
      <main
        className={`flex-1 flex flex-col overflow-hidden transition-[margin-left] duration-200 ease-out ${
          sidebarOpen ? 'ml-56' : 'ml-14'
        }`}
      >
        <header className="flex items-center justify-end gap-1 px-4 py-3 border-b border-gray-800 bg-gray-900/50 shrink-0">
          <button
            type="button"
            className="flex items-center justify-center w-10 h-10 rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white"
            title="Notifications"
          >
            <Bell className="w-5 h-5" />
          </button>
          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileMenuOpen((o) => !o)}
              className="flex items-center justify-center w-10 h-10 rounded-full overflow-hidden bg-gray-700 text-gray-200 hover:bg-gray-600 hover:text-white border border-gray-600"
              title="Profile menu"
            >
              {auth?.user?.profile_picture_url ? (
                <img
                  src={auth.user.profile_picture_url}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-sm font-medium">
                  {(auth?.user?.username ?? auth?.user?.email ?? '?').charAt(0).toUpperCase()}
                </span>
              )}
            </button>
            {profileMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-52 py-1 rounded-lg border border-gray-700 bg-gray-900 shadow-xl z-30">
                <div className="px-3 py-2 border-b border-gray-800">
                  <p className="text-sm font-medium text-white truncate">
                    {auth?.user?.username ?? auth?.user?.email ?? 'User'}
                  </p>
                  {auth?.user?.email && (
                    <p className="text-xs text-gray-500 truncate">{auth.user.email}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => { onTabChange('settings'); setProfileMenuOpen(false) }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800 hover:text-white"
                >
                  <Settings className="w-4 h-4" />
                  Settings
                </button>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen(false)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800 hover:text-white"
                >
                  <UserCircle className="w-4 h-4" />
                  Profile
                </button>
                {onLogout && (
                  <>
                    <div className="my-1 border-t border-gray-700" />
                    <button
                      type="button"
                      onClick={() => { onLogout(); setProfileMenuOpen(false) }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-gray-800"
                    >
                      <LogOut className="w-4 h-4" />
                      Log out
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </header>
        <div className="flex-1 overflow-auto">
          {tab === 'students' && (
            <StudentList
              students={students}
              loading={studentsLoading}
              onStudentsChange={onStudentsChange}
            />
          )}
          {tab === 'attendance' && <AttendanceList />}
          {tab === 'settings' && <SettingsPage />}
        </div>
      </main>
    </div>
  )
}
