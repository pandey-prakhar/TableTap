'use client'

import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase'

type Call = {
  id: string
  request_type: string
  created_at: string
  table_id: string
  tables: { table_number: string } | null
}

export default function AttendantCallsPanel({ restaurantId }: { restaurantId: string }) {
  const [calls, setCalls] = useState<Call[]>([])
  const [resolving, setResolving] = useState<string | null>(null)

  const fetchCalls = useCallback(async () => {
    const res = await fetch(`/api/attendant?restaurantId=${restaurantId}`)
    if (res.ok) {
      const data = await res.json()
      setCalls(data.calls ?? [])
    }
  }, [restaurantId])

  useEffect(() => {
    fetchCalls()

    const supabase = createClient()
    const channel = supabase
      .channel(`attendant-calls-${restaurantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'attendant_calls',
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        () => fetchCalls()
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [restaurantId, fetchCalls])

  async function resolve(callId: string) {
    setResolving(callId)
    await fetch('/api/attendant', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callId }),
    })
    setCalls(prev => prev.filter(c => c.id !== callId))
    setResolving(null)
  }

  if (calls.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="font-medium text-gray-900">Table Requests</h2>
        </div>
        <p className="px-5 py-6 text-sm text-gray-400 text-center">No pending requests.</p>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200">
      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
        <h2 className="font-medium text-gray-900">Table Requests</h2>
        <span className="text-xs bg-red-100 text-red-700 font-semibold px-2 py-0.5 rounded-full">
          {calls.length} pending
        </span>
      </div>
      <div className="divide-y divide-gray-50">
        {calls.map(call => {
          const isBill = call.request_type === 'bill'
          const tableNum = call.tables?.table_number ?? '?'
          const time = new Date(call.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

          return (
            <div key={call.id} className="px-5 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className={`text-lg ${isBill ? '🧾' : '🔔'}`}>
                  {isBill ? '🧾' : '🔔'}
                </span>
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    Table {tableNum}
                    {isBill ? ' — requesting bill' : ' — needs attendant'}
                  </p>
                  <p className="text-xs text-gray-400">{time}</p>
                </div>
              </div>
              <button
                onClick={() => resolve(call.id)}
                disabled={resolving === call.id}
                className="text-xs bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
              >
                {resolving === call.id ? 'Resolving…' : 'Done'}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
