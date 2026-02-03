import { useMemo } from 'react'
import { BarChart3, TrendingUp } from 'lucide-react'
import type { Student, AttendanceRecord } from '@/types/attendance'

interface ReportProps {
  students: Student[]
  attendance: AttendanceRecord[]
}

interface Row {
  studentId: string
  name: string
  roll: string
  total: number
  present: number
  absent: number
  percentage: number
}

export function Report({ students, attendance }: ReportProps) {
  const rows = useMemo((): Row[] => {
    const dates = [...new Set(attendance.map((a) => a.date))].sort()
    const totalDays = dates.length || 1
    return students.map((s) => {
      const byDate = attendance.filter((a) => a.studentId === s.id)
      const present = byDate.filter((a) => a.status === 'present').length
      const absent = byDate.filter((a) => a.status === 'absent').length
      const total = byDate.length
      const percentage = total ? Math.round((present / total) * 100) : 0
      return {
        studentId: s.id,
        name: s.name,
        roll: s.roll,
        total,
        present,
        absent,
        percentage,
      }
    })
  }, [students, attendance])

  const summary = useMemo(() => {
    const totalPresent = rows.reduce((a, r) => a + r.present, 0)
    const totalAbsent = rows.reduce((a, r) => a + r.absent, 0)
    const days = [...new Set(attendance.map((a) => a.date))].length
    return { totalPresent, totalAbsent, days }
  }, [rows, attendance])

  return (
    <div className="p-6">
      <div className="flex items-center gap-2 mb-6">
        <BarChart3 className="w-8 h-8 text-indigo-400" />
        <h2 className="text-2xl font-bold text-white">Attendance Report</h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
            Days Recorded
          </p>
          <p className="text-2xl font-bold text-white mt-1">
            {summary.days}
          </p>
        </div>
        <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
            Total Present
          </p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">
            {summary.totalPresent}
          </p>
        </div>
        <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
            Total Absent
          </p>
          <p className="text-2xl font-bold text-red-400 mt-1">
            {summary.totalAbsent}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-gray-800 bg-gray-900">
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase">
                Roll
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase">
                Name
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase text-center">
                Present
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase text-center">
                Absent
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase text-center">
                Total
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase text-center">
                %
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.studentId}
                className="border-b border-gray-800/80 hover:bg-gray-800/50"
              >
                <td className="px-4 py-3 font-mono text-gray-300">{r.roll}</td>
                <td className="px-4 py-3 text-white">{r.name}</td>
                <td className="px-4 py-3 text-center text-emerald-400">
                  {r.present}
                </td>
                <td className="px-4 py-3 text-center text-red-400">
                  {r.absent}
                </td>
                <td className="px-4 py-3 text-center text-gray-400">
                  {r.total}
                </td>
                <td className="px-4 py-3 text-center">
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      r.percentage >= 75
                        ? 'text-emerald-400'
                        : r.percentage >= 50
                          ? 'text-amber-400'
                          : 'text-red-400'
                    }`}
                  >
                    <TrendingUp className="w-4 h-4" />
                    {r.percentage}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
