import { buildApiUrl } from '@/lib/api'
import { getStoredAuth } from '@/lib/auth'
import type { Student } from '@/types/attendance'

function authHeaders(): Record<string, string> {
  const auth = getStoredAuth()
  return {
    'Content-Type': 'application/json',
    ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}),
  }
}

export interface StudentsResponse {
  data: {
    students: RawStudent[]
    total: number
    page: number
    limit: number
  }
}

interface RawStudent {
  id: number
  student_id: string
  first_name: string
  last_name: string
  full_name?: string
  device_user_id?: string | null
  profile_picture_url?: string | null
  is_active?: boolean
  // returned flat from the JOIN query
  class_id?: number
  class_name?: string
  section_id?: number
  section_name?: string
  roll_number?: number
}

export async function fetchStudents(
  apiBaseUrl: string,
  page = 1,
  limit = 500
): Promise<Student[]> {
  const url = buildApiUrl(apiBaseUrl, `/api/students?page=${page}&limit=${limit}`)
  const res = await fetch(url, { headers: authHeaders() })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Failed to fetch students: ${res.status} ${text}`)
  }
  const json = (await res.json()) as StudentsResponse
  const list: RawStudent[] = json?.data?.students ?? []
  return list.map((s) => ({
    id: s.id,
    student_id: s.student_id,
    first_name: s.first_name,
    last_name: s.last_name,
    full_name: s.full_name ?? `${s.first_name} ${s.last_name}`,
    device_user_id: s.device_user_id ?? null,
    profile_picture_url: s.profile_picture_url ?? null,
    is_active: s.is_active,
    roll_number: s.roll_number,
    class_id: s.class_id,
    class_name: s.class_name,
    section_id: s.section_id,
    section_name: s.section_name,
  }))
}

export async function updateStudentDeviceId(
  apiBaseUrl: string,
  studentId: number,
  deviceUserId: string | null
): Promise<void> {
  const url = buildApiUrl(apiBaseUrl, `/api/students/${studentId}`)
  const res = await fetch(url, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ student: { device_user_id: deviceUserId ?? null } }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Failed to update device ID: ${res.status} ${text}`)
  }
}
