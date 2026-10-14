import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import path from 'node:path'

/** Small file logger (userData/logs/agent.log, rotated at 5 MB) so school-side problems can be read later. */

const MAX_BYTES = 5 * 1024 * 1024
const RECENT_MAX = 200

export interface LogLine {
  at: string
  level: 'info' | 'warn' | 'error'
  message: string
}

const recent: LogLine[] = []
let listener: ((line: LogLine) => void) | null = null

function logFile(): string {
  const dir = path.join(app.getPath('userData'), 'logs')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return path.join(dir, 'agent.log')
}

function write(level: LogLine['level'], message: string) {
  const line: LogLine = { at: new Date().toISOString(), level, message }
  recent.push(line)
  if (recent.length > RECENT_MAX) recent.shift()
  listener?.(line)
  console[level === 'info' ? 'log' : level](`[${level}] ${message}`)

  try {
    const file = logFile()
    if (existsSync(file) && statSync(file).size > MAX_BYTES) renameSync(file, `${file}.1`)
    appendFileSync(file, `${line.at} ${level.toUpperCase()} ${message}\n`)
  } catch {
    // logging must never break the agent
  }
}

export const log = {
  info: (message: string) => write('info', message),
  warn: (message: string) => write('warn', message),
  error: (message: string) => write('error', message),
  recent: () => [...recent],
  onLine: (fn: ((line: LogLine) => void) | null) => {
    listener = fn
  },
  file: () => logFile(),
}

export function errorText(error: unknown): string {
  // zkteco-js wraps errors as { err, command, ip }, sometimes nested
  let cur: any = error
  const commands: string[] = []
  while (cur && cur.err && !(cur instanceof Error)) {
    if (cur.command) commands.push(cur.command)
    cur = cur.err
  }
  const base = cur instanceof Error ? `${(cur as any).code ? `${(cur as any).code} ` : ''}${cur.message}` : String(cur)
  return commands.length ? `${base} [${commands.join(' > ')}]` : base
}
