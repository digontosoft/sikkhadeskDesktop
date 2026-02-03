import type { Student, AttendanceRecord } from '@/types/attendance'

export const dummyStudents: Student[] = [
  { id: '1', name: 'Alice Johnson', roll: '101', class: 'Class 10-A' },
  { id: '2', name: 'Bob Smith', roll: '102', class: 'Class 10-A' },
  { id: '3', name: 'Carol Williams', roll: '103', class: 'Class 10-A' },
  { id: '4', name: 'David Brown', roll: '104', class: 'Class 10-A' },
  { id: '5', name: 'Eva Davis', roll: '105', class: 'Class 10-A' },
  { id: '6', name: 'Frank Miller', roll: '106', class: 'Class 10-A' },
  { id: '7', name: 'Grace Lee', roll: '107', class: 'Class 10-A' },
  { id: '8', name: 'Henry Wilson', roll: '108', class: 'Class 10-A' },
]

export const dummyAttendance: AttendanceRecord[] = [
  { date: '2025-02-01', studentId: '1', status: 'present' },
  { date: '2025-02-01', studentId: '2', status: 'present' },
  { date: '2025-02-01', studentId: '3', status: 'absent' },
  { date: '2025-02-01', studentId: '4', status: 'present' },
  { date: '2025-02-01', studentId: '5', status: 'present' },
  { date: '2025-02-01', studentId: '6', status: 'absent' },
  { date: '2025-02-01', studentId: '7', status: 'present' },
  { date: '2025-02-01', studentId: '8', status: 'present' },
  { date: '2025-02-02', studentId: '1', status: 'present' },
  { date: '2025-02-02', studentId: '2', status: 'absent' },
  { date: '2025-02-02', studentId: '3', status: 'present' },
  { date: '2025-02-02', studentId: '4', status: 'present' },
  { date: '2025-02-02', studentId: '5', status: 'present' },
  { date: '2025-02-02', studentId: '6', status: 'present' },
  { date: '2025-02-02', studentId: '7', status: 'absent' },
  { date: '2025-02-02', studentId: '8', status: 'present' },
]
