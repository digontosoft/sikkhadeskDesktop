export interface Student {
  id: number
  student_id: string
  first_name: string
  last_name: string
  full_name?: string
  roll_number?: number
  class_id?: number
  class_name?: string
  section_id?: number
  section_name?: string
  device_user_id?: string | null
  profile_picture_url?: string | null
  is_active?: boolean
}

export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Half-day' | 'Sick' | 'Excused' | 'Holiday'

export interface AttendanceRecord {
  date: string // YYYY-MM-DD
  studentId: number
  status: AttendanceStatus
  check_in_time?: string
  check_out_time?: string
}
