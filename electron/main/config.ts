import { app } from 'electron'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'

export interface AttendanceConfig {
  apiUrl: string
  deviceIp: string
  devicePort: string
}

const DEFAULT_CONFIG: AttendanceConfig = {
  apiUrl: '',
  deviceIp: '',
  devicePort: '4370',
}

function getConfigPath(): string {
  return path.join(app.getPath('userData'), 'attendance-config.json')
}

export function getConfig(): AttendanceConfig {
  try {
    const p = getConfigPath()
    if (existsSync(p)) {
      const raw = readFileSync(p, 'utf-8')
      const data = JSON.parse(raw) as Partial<AttendanceConfig>
      return { ...DEFAULT_CONFIG, ...data }
    }
  } catch {
    // use defaults
  }
  return { ...DEFAULT_CONFIG }
}

export function setConfig(partial: Partial<AttendanceConfig>): AttendanceConfig {
  const current = getConfig()
  const next = { ...current, ...partial }
  try {
    writeFileSync(getConfigPath(), JSON.stringify(next, null, 2), 'utf-8')
  } catch (e) {
    console.error('Failed to write config', e)
  }
  return next
}
