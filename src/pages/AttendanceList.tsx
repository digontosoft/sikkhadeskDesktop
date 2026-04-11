import { useState, useEffect, useCallback } from 'react'
import { CalendarDays, Loader2, RefreshCw, CheckCircle2, XCircle, Clock, AlertCircle } from 'lucide-react'
import { useApiConfig } from '@/contexts/ApiConfigContext'
import { fetchAttendance } from '@/lib/attendance'
import type { AttendanceEntry } from '@/lib/attendance'

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

const STATUS_STYLES: Record<string, { label: string; className: string; icon: React.ElementType }> = {
  Present:  { label: 'Present',  className: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20', icon: CheckCircle2 },
  Absent:   { label: 'Absent',   className: 'bg-red-500/10 text-red-400 border-red-500/20',             icon: XCircle },
  Late:     { label: 'Late',     className: 'bg-amber-500/10 text-amber-400 border-amber-500/20',       icon: Clock },
  'Half-day': { label: 'Half-day', className: 'bg-orange-500/10 text-orange-400 border-orange-500/20', icon: AlertCircle },
  Sick:     { label: 'Sick',     className: 'bg-purple-500/10 text-purple-400 border-purple-500/20',    icon: AlertCircle },
  Excused:  { label: 'Excused',  className: 'bg-blue-500/10 text-blue-400 border-blue-500/20',         icon: AlertCircle },
  Holiday:  { label: 'Holiday',  className: 'bg-gray-500/10 text-gray-400 border-gray-500/20',         icon: AlertCircle },
}

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? { label: status, className: 'bg-gray-500/10 text-gray-400 border-gray-500/20', icon: AlertCircle }
  const Icon = s.icon
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-medium ${s.className}`}>
      <Icon className="w-3 h-3" />
      {s.label}
    </span>
  )
}

export function AttendanceList() {
  const { apiBaseUrl } = useApiConfig()
  const [dateFrom, setDateFrom] = useState(todayISO())
  const [dateTo, setDateTo] = useState(todayISO())
  const [records, setRecords] = useState<AttendanceEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchAttendance(apiBaseUrl, dateFrom, dateTo)
      setRecords(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }, [apiBaseUrl, dateFrom, dateTo])

  useEffect(() => { load() }, [load])

  // Summary counts
  const summary = records.reduce<Record<string, number>>((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1
    return acc
  }, {})

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center gap-2 mb-6">
        <CalendarDays className="w-8 h-8 text-indigo-400" />
        <h2 className="text-2xl font-bold text-white">Attendance</h2>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-4 mb-6">
        <div>
          <label className="block text-xs font-medium text-gray-400 mb-1.5">From</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-white text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-400 mb-1.5">To</label>
          <input
            type="date"
            value={dateTo}
            min={dateFrom}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-white text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        {/* Quick: Today */}
        <button
          onClick={() => { setDateFrom(todayISO()); setDateTo(todayISO()) }}
          className="px-3 py-2 rounded-lg text-sm text-gray-400 border border-gray-700 hover:bg-gray-800 hover:text-white"
        >
          Today
        </button>
      </div>

      {/* Summary cards */}
      {records.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {Object.entries(summary).map(([status, count]) => {
            const s = STATUS_STYLES[status]
            return (
              <div key={status} className="rounded-xl border border-gray-800 bg-gray-900/50 p-3">
                <p className="text-xs text-gray-500 uppercase tracking-wider">{status}</p>
                <p className={`text-2xl font-bold mt-1 ${s?.className.split(' ').find(c => c.startsWith('text-')) ?? 'text-white'}`}>
                  {count}
                </p>
              </div>
            )
          })}
          <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-3">
            <p className="text-xs text-gray-500 uppercase tracking-wider">Total</p>
            <p className="text-2xl font-bold text-white mt-1">{records.length}</p>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="mb-4 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm px-3 py-2">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-gray-800 bg-gray-900">
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">#</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Date</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Student</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Class</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Status</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Check In</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Check Out</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-gray-500">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
                  Loading attendance…
                </td>
              </tr>
            ) : records.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-gray-500">
                  No attendance records found for this date range
                </td>
              </tr>
            ) : (
              records.map((r, i) => (
                <tr key={r.id} className="border-b border-gray-800/80 hover:bg-gray-800/50 transition-colors">
                  <td className="px-4 py-3 text-gray-500">{i + 1}</td>
                  <td className="px-4 py-3 text-gray-400 text-sm">{r.attendance_date.slice(0, 10)}</td>
                  <td className="px-4 py-3">
                    <p className="text-white text-sm">{r.student_full_name ?? `${r.student_first_name} ${r.student_last_name}`}</p>
                    <p className="text-gray-500 text-xs font-mono">{r.student_student_id}</p>
                  </td>
                  <td className="px-4 py-3 text-gray-400 text-sm">
                    {r.class_name ?? '—'}
                    {r.section_name && <span className="text-gray-600"> / {r.section_name}</span>}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-4 py-3 font-mono text-sm text-gray-300">
                    {r.check_in_time ?? '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-sm text-gray-300">
                    {r.check_out_time ?? '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-sm text-gray-500">
        {records.length} record{records.length !== 1 ? 's' : ''} found
      </p>
    </div>
  )
}
