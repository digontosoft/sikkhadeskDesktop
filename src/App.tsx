import { useState, useEffect } from 'react'
import { Dashboard } from '@/pages/Dashboard'
import { dummyStudents, dummyAttendance } from '@/data/dummy'
import type { AttendanceRecord } from '@/types/attendance'
import './App.css'

export default function App() {
  const [tab, setTab] = useState<'students' | 'attendance' | 'report' | 'settings'>(
    'students'
  )
  const [students] = useState(dummyStudents)
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(
    dummyAttendance
  )

  // Push data to main process for 5-min server sync
  useEffect(() => {
    if (typeof window !== 'undefined' && window.ipcRenderer?.invoke) {
      window.ipcRenderer.invoke('attendance-push', { students, attendance })
    }
  }, [students, attendance])

  return (
    <Dashboard
      tab={tab}
      onTabChange={setTab}
      students={students}
      attendance={attendance}
      onAttendanceUpdate={setAttendance}
    />
  )
}
