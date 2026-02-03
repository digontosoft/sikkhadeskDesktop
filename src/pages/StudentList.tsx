import { UserCircle } from 'lucide-react'
import type { Student } from '@/types/attendance'

interface StudentListProps {
  students: Student[]
}

export function StudentList({ students }: StudentListProps) {
  return (
    <div className="p-6">
      <div className="flex items-center gap-2 mb-6">
        <UserCircle className="w-8 h-8 text-indigo-400" />
        <h2 className="text-2xl font-bold text-white">Student List</h2>
      </div>
      <div className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-gray-800 bg-gray-900">
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                #
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                Roll
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                Name
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                Class
              </th>
            </tr>
          </thead>
          <tbody>
            {students.map((s, i) => (
              <tr
                key={s.id}
                className="border-b border-gray-800/80 hover:bg-gray-800/50 transition-colors"
              >
                <td className="px-4 py-3 text-gray-500">{i + 1}</td>
                <td className="px-4 py-3 font-mono text-gray-300">{s.roll}</td>
                <td className="px-4 py-3 text-white">{s.name}</td>
                <td className="px-4 py-3 text-gray-400">{s.class}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-sm text-gray-500">
        Total: {students.length} students
      </p>
    </div>
  )
}
