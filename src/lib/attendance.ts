import { buildApiUrl } from '@/lib/api'
import { getStoredAuth } from '@/lib/auth'

function authHeaders(): Record<string, string> {
  const auth = getStoredAuth()
  return {
    'Content-Type': 'application/json',
    ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}),
  }
}

export interface AttendanceEntry {
  id: number
  student_id: number
  class_id: number
  section_id: number | null
  attendance_date: string
  status: string
  check_in_time: string | null
  check_out_time: string | null
  remarks: string | null
  student_full_name: string
  student_first_name: string
  student_last_name: string
  student_student_id: string
  class_name: string | null
  section_name: string | null
  roll_number: number | null
}

export async function fetchAttendance(
  apiBaseUrl: string,
  dateFrom: string,
  dateTo: string,
): Promise<AttendanceEntry[]> {
  const params = new URLSearchParams({ date_from: dateFrom, date_to: dateTo, sortBy: 'attendance_date', sortOrder: 'desc' })
  const url = buildApiUrl(apiBaseUrl, `/api/attendance/student?${params}`)
  const res = await fetch(url, { headers: authHeaders() })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Failed to fetch attendance: ${res.status} ${text}`)
  }
  const json = await res.json() as { data?: AttendanceEntry[] }
  return json?.data ?? []
}
