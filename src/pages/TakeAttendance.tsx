import { useState, useEffect } from 'react'
import { ClipboardCheck, Check, X, Save } from 'lucide-react'
import type { Student, AttendanceRecord, AttendanceStatus } from '@/types/attendance'

interface TakeAttendanceProps {
  students: Student[]
  attendance: AttendanceRecord[]
  onSave: (records: AttendanceRecord[]) => void
}

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

export function TakeAttendance({
  students,
  attendance,
  onSave,
}: TakeAttendanceProps) {
  const [date, setDate] = useState(todayISO())
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({})

  useEffect(() => {
    const byDate = attendance.filter((a) => a.date === date)
    const next: Record<string, AttendanceStatus> = {}
    students.forEach((s) => {
      const rec = byDate.find((a) => a.studentId === s.id)
      next[s.id] = rec?.status ?? 'present'
    })
    setMarks(next)
  }, [date, students, attendance])

  const handleSetStatus = (studentId: string, status: AttendanceStatus) => {
    setMarks((prev) => ({ ...prev, [studentId]: status }))
  }

  const handleSave = () => {
    const forDate: AttendanceRecord[] = students.map((s) => ({
      date,
      studentId: s.id,
      status: marks[s.id] ?? 'present',
    }))
    const otherDays = attendance.filter((a) => a.date !== date)
    onSave([...otherDays, ...forDate])
  }

  const displayStatus = (studentId: string) => marks[studentId] ?? 'present'

  return (
    <div className="p-6">
      <div className="flex items-center gap-2 mb-6">
        <ClipboardCheck className="w-8 h-8 text-indigo-400" />
        <h2 className="text-2xl font-bold text-white">Take Attendance</h2>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-gray-400">
          Date
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </label>
        <button
          onClick={handleSave}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
        >
          <Save className="w-4 h-4" />
          Save
        </button>
      </div>

      <div className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-gray-800 bg-gray-900">
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase">
                #
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase">
                Roll
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase">
                Name
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {students.map((s, i) => (
              <tr
                key={s.id}
                className="border-b border-gray-800/80 hover:bg-gray-800/50"
              >
                <td className="px-4 py-3 text-gray-500">{i + 1}</td>
                <td className="px-4 py-3 font-mono text-gray-300">{s.roll}</td>
                <td className="px-4 py-3 text-white">{s.name}</td>
                <td className="px-4 py-3">
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleSetStatus(s.id, 'present')}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                        displayStatus(s.id) === 'present'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                      Present
                    </button>
                    <button
                      onClick={() => handleSetStatus(s.id, 'absent')}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                        displayStatus(s.id) === 'absent'
                          ? 'bg-red-600 text-white'
                          : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
                      }`}
                    >
                      <X className="w-4 h-4" />
                      Absent
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
