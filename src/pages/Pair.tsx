import { FormEvent, useState } from 'react'
import { Link2, Loader2 } from 'lucide-react'

interface PairProps {
  revoked: boolean
}

export function Pair({ revoked }: PairProps) {
  const [serverUrl, setServerUrl] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const result = await window.agent.pair(serverUrl, code)
      if (!result.ok) setError(result.error ?? 'Pairing failed')
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2.5 text-white placeholder-gray-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500'

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-950 px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-white">SikkhaDesk Attendance</h1>
          <p className="text-gray-500 text-sm mt-1">Connect this computer to your school</p>
        </div>

        <form onSubmit={handleSubmit} className="rounded-xl border border-gray-800 bg-gray-900/80 p-6 shadow-xl space-y-4">
          {revoked && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm px-3 py-2">
              This computer was disconnected from the server. Pair it again with a new code.
            </div>
          )}
          {error && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm px-3 py-2">{error}</div>
          )}

          <div>
            <label htmlFor="serverUrl" className="block text-sm font-medium text-gray-400 mb-1.5">
              Server address
            </label>
            <input
              id="serverUrl"
              type="url"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="https://api.yourschool.com"
              required
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="code" className="block text-sm font-medium text-gray-400 mb-1.5">
              Pairing code
            </label>
            <input
              id="code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX"
              maxLength={9}
              required
              className={`${inputClass} font-mono tracking-widest text-center text-lg`}
            />
            <p className="mt-1.5 text-xs text-gray-500">
              In the web app: Attendance → Devices → Add agent. The code works once, for 30 minutes.
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50 disabled:pointer-events-none"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
            {loading ? 'Connecting…' : 'Connect'}
          </button>
        </form>
      </div>
    </div>
  )
}
