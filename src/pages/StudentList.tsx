import { useState } from 'react'
import { UserCircle, Loader2, Check, X, Pencil, MonitorSmartphone, Trash2 } from 'lucide-react'
import { useApiConfig } from '@/contexts/ApiConfigContext'
import { updateStudentDeviceId } from '@/lib/students'
import type { Student } from '@/types/attendance'

interface StudentListProps {
  students: Student[]
  loading?: boolean
  onStudentsChange: (students: Student[]) => void
}

export function StudentList({ students, loading, onStudentsChange }: StudentListProps) {
  const { apiBaseUrl } = useApiConfig()
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editValue, setEditValue] = useState('')
  const [savingId, setSavingId] = useState<number | null>(null)
  const [deviceActionId, setDeviceActionId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const startEdit = (s: Student) => {
    setEditingId(s.id)
    setEditValue(s.device_user_id ?? '')
    setError(null)
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditValue('')
    setError(null)
  }

  const saveEdit = async (s: Student) => {
    const value = editValue.trim() || null
    setSavingId(s.id)
    setError(null)
    try {
      const name = s.full_name ?? `${s.first_name} ${s.last_name}`
      if (window.ipcRenderer?.invoke) {
        // Update device + API together
        const result = await window.ipcRenderer.invoke('device-update-user', {
          studentId: s.id,
          oldDeviceUserId: s.device_user_id ?? null,
          newDeviceUserId: value,
          name,
        }) as { ok: boolean; error?: string }
        if (!result.ok) {
          setError(`Device update failed: ${result.error}`)
          return
        }
      } else {
        // Fallback: API only (dev/browser mode)
        await updateStudentDeviceId(apiBaseUrl, s.id, value)
      }
      onStudentsChange(students.map((st) => st.id === s.id ? { ...st, device_user_id: value } : st))
      setEditingId(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setSavingId(null)
    }
  }

  const handleAddToDevice = async (s: Student) => {
    if (!window.ipcRenderer?.invoke) return
    setDeviceActionId(s.id)
    setError(null)
    try {
      const name = s.full_name ?? `${s.first_name} ${s.last_name}`
      const result = await window.ipcRenderer.invoke('device-add-user', { studentId: s.id, name }) as { ok: boolean; deviceUserId: string; error?: string }
      if (result.ok) {
        onStudentsChange(students.map((st) => st.id === s.id ? { ...st, device_user_id: result.deviceUserId } : st))
      } else {
        setError(`Add failed: ${result.error}`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add to device')
    } finally {
      setDeviceActionId(null)
    }
  }

  const handleRemoveFromDevice = async (s: Student) => {
    if (!window.ipcRenderer?.invoke || !s.device_user_id) return
    setDeviceActionId(s.id)
    setError(null)
    try {
      const result = await window.ipcRenderer.invoke('device-remove-user', { studentId: s.id, deviceUserId: s.device_user_id }) as { ok: boolean; error?: string }
      if (result.ok) {
        onStudentsChange(students.map((st) => st.id === s.id ? { ...st, device_user_id: null } : st))
      } else {
        setError(`Remove failed: ${result.error}`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove from device')
    } finally {
      setDeviceActionId(null)
    }
  }

  const mapped = students.filter((s) => s.device_user_id).length

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <UserCircle className="w-8 h-8 text-indigo-400" />
          <h2 className="text-2xl font-bold text-white">Student List</h2>
        </div>
        {mapped > 0 && (
          <span className="text-sm text-indigo-400 bg-indigo-400/10 border border-indigo-400/20 rounded-lg px-3 py-1">
            {mapped} / {students.length} on device
          </span>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm px-3 py-2 flex items-center justify-between">
          {error}
          <button onClick={() => setError(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-gray-800 bg-gray-900">
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">#</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Student ID</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Name</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Class</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Section</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                Device ID
                <span className="ml-1 text-gray-600 normal-case font-normal">(ZKTeco)</span>
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">Device</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-gray-500">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
                  Loading students…
                </td>
              </tr>
            ) : students.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-gray-500">
                  No students found
                </td>
              </tr>
            ) : (
              students.map((s, i) => {
                const isOnDevice = !!s.device_user_id
                const isDeviceLoading = deviceActionId === s.id
                return (
                  <tr key={s.id} className="border-b border-gray-800/80 hover:bg-gray-800/50 transition-colors">
                    <td className="px-4 py-3 text-gray-500">{i + 1}</td>
                    <td className="px-4 py-3 font-mono text-gray-300">{s.student_id}</td>
                    <td className="px-4 py-3 text-white">{s.full_name ?? `${s.first_name} ${s.last_name}`}</td>
                    <td className="px-4 py-3 text-gray-400">{s.class_name ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-400">{s.section_name ?? '—'}</td>

                    {/* Device ID with inline edit */}
                    <td className="px-4 py-3">
                      {editingId === s.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            autoFocus
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(s); if (e.key === 'Escape') cancelEdit() }}
                            placeholder="e.g. 42"
                            className="w-24 rounded-md border border-gray-600 bg-gray-800 px-2 py-1 text-sm text-white focus:border-indigo-500 focus:outline-none"
                          />
                          <button
                            onClick={() => saveEdit(s)}
                            disabled={savingId === s.id}
                            className="flex items-center justify-center w-7 h-7 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                          >
                            {savingId === s.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          </button>
                          <button onClick={cancelEdit} className="flex items-center justify-center w-7 h-7 rounded-md bg-gray-700 hover:bg-gray-600 text-gray-300">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 group">
                          <span className={`font-mono text-sm ${isOnDevice ? 'text-indigo-400' : 'text-gray-600'}`}>
                            {s.device_user_id ?? 'Not set'}
                          </span>
                          <button
                            onClick={() => startEdit(s)}
                            className="opacity-0 group-hover:opacity-100 flex items-center justify-center w-6 h-6 rounded text-gray-400 hover:text-white hover:bg-gray-700 transition-opacity"
                            title="Edit device ID manually"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Add / Remove from device */}
                    <td className="px-4 py-3">
                      {isDeviceLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                      ) : isOnDevice ? (
                        <button
                          onClick={() => handleRemoveFromDevice(s)}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors"
                          title="Remove from device"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      ) : (
                        <button
                          onClick={() => handleAddToDevice(s)}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 hover:bg-indigo-500/20 transition-colors"
                          title="Add to device"
                        >
                          <MonitorSmartphone className="w-3.5 h-3.5" />
                          Add
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-sm text-gray-500">
        Total: {students.length} students
        {mapped > 0 && (
          <span className="ml-2 text-indigo-400">· {mapped} mapped to device</span>
        )}
      </p>
    </div>
  )
}
