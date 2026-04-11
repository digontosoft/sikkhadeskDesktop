import { useState, useEffect } from 'react'
import { ApiConfigProvider, useApiConfig } from '@/contexts/ApiConfigContext'
import { Dashboard } from '@/pages/Dashboard'
import { Login } from '@/pages/Login'
import { fetchStudents } from '@/lib/students'
import { getStoredAuth, clearStoredAuth } from '@/lib/auth'
import type { Student } from '@/types/attendance'
import './App.css'

function AppContent() {
  const { apiBaseUrl, isLoading: configLoading } = useApiConfig()
  const [authenticated, setAuthenticated] = useState<boolean | null>(null)
  const [tab, setTab] = useState<'students' | 'attendance' | 'settings'>('students')
  const [students, setStudents] = useState<Student[]>([])
  const [studentsLoading, setStudentsLoading] = useState(false)

  useEffect(() => {
    const auth = getStoredAuth()
    setAuthenticated(!!auth?.token)
    if (auth?.token) {
      window.ipcRenderer?.invoke('set-auth-token', auth.token)
    }
  }, [])

  useEffect(() => {
    if (!authenticated || configLoading) return
    setStudentsLoading(true)
    fetchStudents(apiBaseUrl)
      .then((data) => { console.log('[students] fetched:', data.length, data[0]); setStudents(data) })
      .catch((e) => console.error('[students] error:', e))
      .finally(() => setStudentsLoading(false))
  }, [authenticated, apiBaseUrl, configLoading])

  useEffect(() => {
    if (authenticated && typeof window !== 'undefined' && window.ipcRenderer?.invoke) {
      window.ipcRenderer.invoke('attendance-push', {})
    }
  }, [authenticated])

  const handleLogout = () => {
    clearStoredAuth()
    setAuthenticated(false)
    setStudents([])
  }

  if (authenticated === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-950">
        <div className="w-8 h-8 border-2 border-gray-700 border-t-indigo-500 rounded-full animate-spin" />
      </div>
    )
  }

  if (!authenticated) {
    return <Login onSuccess={() => setAuthenticated(true)} />
  }

  return (
    <Dashboard
      tab={tab}
      onTabChange={setTab}
      students={students}
      studentsLoading={studentsLoading}
      onStudentsChange={setStudents}
onLogout={handleLogout}
    />
  )
}

export default function App() {
  return (
    <ApiConfigProvider>
      <AppContent />
    </ApiConfigProvider>
  )
}
