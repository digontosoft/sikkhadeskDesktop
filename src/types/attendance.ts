export interface Student {
  id: string
  name: string
  roll: string
  class: string
}

export type AttendanceStatus = 'present' | 'absent'

export interface AttendanceRecord {
  date: string // YYYY-MM-DD
  studentId: string
  status: AttendanceStatus
}
