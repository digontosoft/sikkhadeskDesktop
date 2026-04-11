import { buildApiUrl } from '@/lib/api'
import type { AuthUser, LoginResponse } from '@/types/auth'

const TOKEN_KEY = 'attendance_token'
const USER_KEY = 'attendance_user'

export interface StoredAuth {
  token: string
  user: AuthUser | null
}

export function getStoredAuth(): StoredAuth | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) return null
    const userRaw = localStorage.getItem(USER_KEY)
    const user = userRaw ? (JSON.parse(userRaw) as AuthUser) : null
    return { token, user }
  } catch {
    return null
  }
}

export function setStoredAuth(token: string, user: AuthUser | null): void {
  localStorage.setItem(TOKEN_KEY, token)
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user))
  } else {
    localStorage.removeItem(USER_KEY)
  }
  window.ipcRenderer?.invoke('set-auth-token', token)
}

export function clearStoredAuth(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  window.ipcRenderer?.invoke('set-auth-token', null)
}

export async function login(
  apiBaseUrl: string | undefined,
  usernameOrEmail: string,
  password: string
): Promise<{ token: string; user: AuthUser | null }> {
  const url = buildApiUrl(apiBaseUrl, '/api/auth/login')
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username_or_email: usernameOrEmail, password }),
  })
  const json = (await res.json()) as LoginResponse & { error?: string }
  if (!res.ok) {
    const message = json?.message ?? json?.error ?? `Login failed (${res.status})`
    throw new Error(message)
  }
  const data = json.data
  const token = data?.access_token
  if (!token) throw new Error('No token in response')
  return { token, user: data?.user ?? null }
}
