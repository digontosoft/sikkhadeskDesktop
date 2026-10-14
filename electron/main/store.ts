import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Persistent agent settings in userData/agent.json. The agent key is encrypted with the OS keychain
 * (safeStorage / DPAPI on Windows) when available.
 */

export interface PairingInfo {
  serverUrl: string
  agentId: number
  agentName: string
  institutionId: number
  institutionName: string | null
  pairedAt: string
}

interface StoredFile {
  pairing: PairingInfo | null
  agentKeyEncrypted: string | null // base64 of safeStorage output
  agentKeyPlain: string | null // only when OS encryption is unavailable
}

const EMPTY: StoredFile = { pairing: null, agentKeyEncrypted: null, agentKeyPlain: null }

function filePath(): string {
  return path.join(app.getPath('userData'), 'agent.json')
}

export function writeJsonAtomic(file: string, data: unknown) {
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8')
  renameSync(tmp, file)
}

function read(): StoredFile {
  try {
    const p = filePath()
    if (existsSync(p)) return { ...EMPTY, ...JSON.parse(readFileSync(p, 'utf-8')) }
  } catch {
    // corrupted file: treat as not paired
  }
  return { ...EMPTY }
}

export function getPairing(): PairingInfo | null {
  return read().pairing
}

export function getAgentKey(): string | null {
  const data = read()
  if (data.agentKeyEncrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(data.agentKeyEncrypted, 'base64'))
    } catch {
      return null
    }
  }
  return data.agentKeyPlain
}

export function savePairing(pairing: PairingInfo, agentKey: string) {
  const encrypted = safeStorage.isEncryptionAvailable()
  writeJsonAtomic(filePath(), {
    pairing,
    agentKeyEncrypted: encrypted ? safeStorage.encryptString(agentKey).toString('base64') : null,
    agentKeyPlain: encrypted ? null : agentKey,
  } satisfies StoredFile)
}

export function clearPairing() {
  writeJsonAtomic(filePath(), EMPTY)
}
