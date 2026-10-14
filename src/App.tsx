import { useEffect, useState } from 'react'
import type { AgentState } from '../electron/main/agent'
import { Pair } from '@/pages/Pair'
import { Status } from '@/pages/Status'
import './App.css'

export default function App() {
  const [state, setState] = useState<AgentState | null>(null)

  useEffect(() => {
    window.agent.getState().then(setState)
    return window.agent.onState(setState)
  }, [])

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-950">
        <div className="w-8 h-8 border-2 border-gray-700 border-t-indigo-500 rounded-full animate-spin" />
      </div>
    )
  }

  return state.pairing && !state.revoked ? <Status state={state} /> : <Pair revoked={state.revoked} />
}
