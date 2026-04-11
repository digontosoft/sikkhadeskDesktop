/** Default base URL when config.apiUrl is not set */
export const DEFAULT_API_BASE = 'http://localhost:3000'

/**
 * Build a full API URL from base and path.
 * Use with apiBaseUrl from useApiConfig().
 */
export function buildApiUrl(baseUrl: string | undefined, path: string): string {
  const base = (baseUrl || DEFAULT_API_BASE).replace(/\/+$/, '')
  const p = path.startsWith('/') ? path : `/${path}`
  return `${base}${p}`
}
