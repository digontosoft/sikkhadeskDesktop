/** Calls to the SikkhaDesk server's /api/device-agent endpoints. */

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
  }
}

export function normalizeServerUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').replace(/\/api$/, '')
}

export async function apiRequest<T>(
  serverUrl: string,
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; agentKey?: string | null; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000)
  try {
    const res = await fetch(`${normalizeServerUrl(serverUrl)}/api/device-agent${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.agentKey ? { Authorization: `Bearer ${options.agentKey}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    })
    const text = await res.text()
    let json: any = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      // non-JSON error page
    }
    if (!res.ok) {
      const message = Array.isArray(json?.message) ? json.message.join(', ') : json?.message
      throw new ApiError(res.status, message || `HTTP ${res.status}`)
    }
    return json as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    const message = (error as Error)?.name === 'AbortError' ? 'Server did not answer in time' : (error as Error)?.message
    throw new ApiError(0, `Cannot reach server: ${message}`)
  } finally {
    clearTimeout(timer)
  }
}

export interface PairResponse {
  data: {
    agent_key: string
    agent: { id: number; name: string }
    institution: { id: number; name: string | null }
  }
}

export interface ConfigResponse {
  data: {
    agent: { id: number; name: string }
    institution: { id: number; name: string | null }
    timezone: string
    server_time: string
    poll_interval_seconds: number
    devices: { id: number; name: string; ip_address: string; port: number; comm_key: string | null; sync_from: string }[]
  }
}

export interface DeviceCommand {
  id: number
  device_id: number
  command: 'add_user' | 'delete_user' | 'read_users' | 'sync_time'
  payload: { device_user_id?: string; name?: string; card_number?: string | null } | null
}

export interface CommandsResponse {
  data: DeviceCommand[]
}

export interface UploadResponse {
  data: { accepted: number; duplicates: number; rejected: { index: number; reason: string }[] }
}
