import { ipcMain } from 'electron'
import { getConfig } from './config'
import Zkteco from 'zkteco-js'

const SYNC_INTERVAL_MS = 5 * 60 * 1000 // 5 minutes

let syncTimer: ReturnType<typeof setInterval> | null = null
let currentWindow: Electron.BrowserWindow | null = null
let storedToken: string | null = null

// Called from renderer after login to keep token available in main process
export function setAuthToken(token: string | null) {
  storedToken = token
}

function getApiUrl(): string {
  const env = process.env.ATTENDANCE_API_URL
  if (env) return env
  return getConfig().apiUrl || ''
}

interface DevicePunch {
  user_id: string
  record_time: string // "Tue Jan 20 2026 23:12:31 GMT+0600 (...)"
}

interface ApiStudent {
  id: number
  device_user_id?: string | null
  class_id?: number
  section_id?: number
}

async function fetchStudentsFromApi(baseUrl: string): Promise<ApiStudent[]> {
  if (!storedToken) throw new Error('Not authenticated')
  const url = `${baseUrl.replace(/\/+$/, '')}/api/students?page=1&limit=500`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${storedToken}`, 'Content-Type': 'application/json' },
  })
  if (!res.ok) throw new Error(`Failed to fetch students: ${res.status}`)
  const json = await res.json() as { data?: { students?: ApiStudent[] } }
  const students = json?.data?.students ?? []
  console.log(`[sync] fetched ${students.length} students, mapped: ${students.filter(s => s.device_user_id).length}`)
  return students
}

async function readDevicePunches(): Promise<DevicePunch[]> {
  const { deviceIp, devicePort } = getConfig()
  if (!deviceIp) throw new Error('Device IP not configured')

  const port = Number(devicePort || '4370') || 4370
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const device = new (Zkteco as any)(deviceIp, port, 5200, 5000)

  try {
    await device.createSocket()
    const logs = await device.getAttendances()
    await device.disconnect()
    const arr = Array.isArray(logs) ? logs : (logs?.data ?? [])
    console.log(`[device] raw logs count: ${arr.length}`)
    if (arr.length > 0) console.log('[device] sample log:', JSON.stringify(arr[0]))
    return arr
  } catch (error) {
    try { await device.disconnect() } catch { /* ignore */ }
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`Failed to read device: ${message}`)
  }
}

interface AttendanceItem {
  student_id: number
  status: string
  check_in_time?: string
  check_out_time?: string
}

interface AttendancePayload {
  class_id: number
  section_id: number | null
  attendance_date: string
  students: AttendanceItem[]
}

function buildAttendancePayloads(
  punches: DevicePunch[],
  students: ApiStudent[],
  date: string
): AttendancePayload[] {
  const mappedStudents = students.filter((s) => s.device_user_id)

  // Group punches by userId -> date -> HH:mm:ss times
  const punchMap = new Map<string, string[]>()
  for (const punch of punches) {
    const dt = new Date(punch.record_time)
    // Use local date (device is in local timezone)
    const y = dt.getFullYear()
    const m = String(dt.getMonth() + 1).padStart(2, '0')
    const d = String(dt.getDate()).padStart(2, '0')
    const punchDate = `${y}-${m}-${d}`
    if (punchDate !== date) continue
    const timeStr = dt.toTimeString().slice(0, 8) // HH:mm:ss
    const userId = String(punch.user_id)
    const times = punchMap.get(userId) ?? []
    times.push(timeStr)
    punchMap.set(userId, times)
  }
  console.log(`[sync] punchMap for ${date}:`, Object.fromEntries(punchMap))

  // Group students by class_id + section_id
  const groups = new Map<string, { class_id: number; section_id: number | null; items: AttendanceItem[] }>()

  for (const student of mappedStudents) {
    const classId = student.class_id
    const sectionId = student.section_id
    console.log(`[sync] student id=${student.id} device_user_id=${student.device_user_id} class_id=${classId} section_id=${sectionId}`)
    if (!classId) continue

    const key = `${classId}_${sectionId}`
    if (!groups.has(key)) groups.set(key, { class_id: classId, section_id: sectionId ?? null, items: [] })

    const times = punchMap.get(String(student.device_user_id ?? '')) ?? []
    times.sort()

    const item: AttendanceItem = {
      student_id: student.id,
      status: times.length > 0 ? 'Present' : 'Absent',
      ...(times.length > 0 ? { check_in_time: times[0] } : {}),
      ...(times.length > 1 ? { check_out_time: times[times.length - 1] } : {}),
    }

    groups.get(key)!.items.push(item)
  }

  return Array.from(groups.values()).map((g) => ({
    class_id: g.class_id,
    section_id: g.section_id,
    attendance_date: date,
    students: g.items,
  }))
}

async function syncFromDevice(): Promise<{ ok: boolean; error?: string; synced?: number }> {
  const baseUrl = getApiUrl()
  if (!baseUrl || !baseUrl.startsWith('http')) {
    return { ok: false, error: 'API URL not configured' }
  }
  if (!storedToken) {
    return { ok: false, error: 'Not authenticated — please log in' }
  }

  try {
    const [punches, students] = await Promise.all([
      readDevicePunches(),
      fetchStudentsFromApi(baseUrl),
    ])

    const today = new Date().toISOString().slice(0, 10)
    console.log(`[sync] date=${today}, punches=${punches.length}, students=${students.length}`)
    if (punches.length > 0) {
      console.log('[sync] sample punch:', JSON.stringify(punches[0]))
    }
    const payloads = buildAttendancePayloads(punches, students, today)
    console.log(`[sync] payloads=${payloads.length}`, JSON.stringify(payloads.map(p => ({ class_id: p.class_id, section_id: p.section_id, students: p.students.length }))))

    if (payloads.length === 0) {
      return { ok: true, synced: 0, error: 'No mapped students with punches today' }
    }

    let totalSynced = 0
    const errors: string[] = []
    const base = baseUrl.replace(/\/+$/, '')
    const headers = { Authorization: `Bearer ${storedToken}`, 'Content-Type': 'application/json' }

    for (const payload of payloads) {
      const res = await fetch(`${base}/api/attendance/student/device-sync`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        const json = await res.json() as { data?: { inserted: number; updated: number } }
        totalSynced += (json?.data?.inserted ?? 0) + (json?.data?.updated ?? 0)
      } else {
        const text = await res.text()
        errors.push(`Class ${payload.class_id}: ${res.status} ${text}`)
      }
    }

    if (errors.length > 0) {
      return { ok: false, error: errors.join('; '), synced: totalSynced }
    }

    return { ok: true, synced: totalSynced }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

function startSyncInterval() {
  if (syncTimer) return
  syncTimer = setInterval(async () => {
    const result = await syncFromDevice()
    if (currentWindow && !currentWindow.isDestroyed()) {
      currentWindow.webContents.send('sync-result', {
        ok: result.ok,
        error: result.error,
        synced: result.synced,
        at: new Date().toISOString(),
      })
    }
  }, SYNC_INTERVAL_MS)
}

async function connectDevice() {
  const { deviceIp, devicePort } = getConfig()
  if (!deviceIp) throw new Error('Device IP not configured')
  const port = Number(devicePort || '4370') || 4370
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const device = new (Zkteco as any)(deviceIp, port, 5200, 5000)
  await device.createSocket()
  return device
}

async function addUserToDevice(
  studentDbId: number,
  name: string,
): Promise<{ ok: boolean; deviceUserId: string; error?: string }> {
  let device: unknown = null
  try {
    device = await connectDevice()
    const deviceUserId = String(studentDbId)
    // uid = slot number (same as deviceUserId for simplicity)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (device as any).setUser(studentDbId, deviceUserId, name, '', 0)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (device as any).disconnect()
    return { ok: true, deviceUserId }
  } catch (error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    try { await (device as any)?.disconnect() } catch { /* ignore */ }
    return { ok: false, deviceUserId: '', error: error instanceof Error ? error.message : String(error) }
  }
}

async function removeUserFromDevice(deviceUserId: string): Promise<{ ok: boolean; error?: string }> {
  let device: unknown = null
  try {
    device = await connectDevice()
    // getUsers() to find the uid (slot) for this userId
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const usersData = await (device as any).getUsers()
    const users: { uid: number; userId: string }[] = usersData?.data ?? usersData ?? []
    console.log(`[device] getUsers count: ${users.length}, looking for userId="${deviceUserId}"`)

    const match = users.find((u) => String(u.userId) === String(deviceUserId))
    if (!match) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (device as any).disconnect()
      return { ok: false, error: `User with device ID "${deviceUserId}" not found on device` }
    }

    console.log(`[device] deleting uid=${match.uid} userId=${match.userId}`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (device as any).deleteUser(match.uid)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (device as any).disconnect()
    return { ok: true }
  } catch (error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    try { await (device as any)?.disconnect() } catch { /* ignore */ }
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

async function updateStudentDeviceId(
  studentId: number,
  deviceUserId: string | null,
): Promise<void> {
  const baseUrl = getApiUrl()
  if (!baseUrl || !storedToken) return
  await fetch(`${baseUrl.replace(/\/+$/, '')}/api/students/${studentId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${storedToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ student: { device_user_id: deviceUserId } }),
  })
}

export function registerSyncHandlers(win: Electron.BrowserWindow | null) {
  currentWindow = win

  ipcMain.handle('attendance-push', () => {
    startSyncInterval()
    return { received: true }
  })

  ipcMain.handle('sync-now', async () => syncFromDevice())

  ipcMain.handle('set-auth-token', (_event, token: string | null) => {
    setAuthToken(token)
  })

  ipcMain.handle('device-add-user', async (_event, { studentId, name }: { studentId: number; name: string }) => {
    const result = await addUserToDevice(studentId, name)
    if (result.ok) {
      await updateStudentDeviceId(studentId, result.deviceUserId)
    }
    return result
  })

  ipcMain.handle('device-remove-user', async (_event, { studentId, deviceUserId }: { studentId: number; deviceUserId: string }) => {
    const result = await removeUserFromDevice(deviceUserId)
    if (result.ok) {
      await updateStudentDeviceId(studentId, null)
    }
    return result
  })

  // Called when admin manually edits device ID via pencil icon
  ipcMain.handle('device-update-user', async (_event, { studentId, oldDeviceUserId, newDeviceUserId, name }: { studentId: number; oldDeviceUserId: string | null; newDeviceUserId: string | null; name: string }) => {
    // Remove old user from device if existed
    if (oldDeviceUserId) {
      await removeUserFromDevice(oldDeviceUserId)
    }
    // Add new user if a new ID was provided
    if (newDeviceUserId) {
      let device: unknown = null
      try {
        device = await connectDevice()
        const uid = Number(newDeviceUserId)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (device as any).setUser(uid, newDeviceUserId, name, '', 0)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (device as any).disconnect()
      } catch (error) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        try { await (device as any)?.disconnect() } catch { /* ignore */ }
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    }
    // Save to API
    await updateStudentDeviceId(studentId, newDeviceUserId)
    return { ok: true }
  })

  startSyncInterval()
}

export function setSyncWindow(win: Electron.BrowserWindow | null) {
  currentWindow = win
}
