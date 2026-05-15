'use client'

import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase'

type RecentOrder = {
  id: string
  status: string
  created_at: string
  tableNumber: string
  total: number
  items: string
}

type Stats = {
  orderCount: number
  revenue: number
  activeSessions: number
  recentOrders: RecentOrder[]
}

const fmt = (n: number) => `₹${n.toLocaleString('en-IN')}`

const statusBadge: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  confirmed: 'bg-blue-100 text-blue-800',
  ready: 'bg-green-100 text-green-800',
  served: 'bg-gray-100 text-gray-600',
}

export default function DashboardLive({
  restaurantId,
  initial,
}: {
  restaurantId: string
  initial: Stats
}) {
  const [stats, setStats] = useState<Stats>(initial)

  const fetchStats = useCallback(async () => {
    const res = await fetch(`/api/owner/stats?restaurantId=${restaurantId}`)
    if (res.ok) {
      const data = await res.json()
      setStats(data)
    }
  }, [restaurantId])

  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel(`dashboard-orders-${restaurantId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `restaurant_id=eq.${restaurantId}` },
        () => fetchStats()
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [restaurantId, fetchStats])

  return (
    <>
      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-sm text-gray-500">Orders today</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">{stats.orderCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-sm text-gray-500">Revenue today</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">{fmt(stats.revenue)}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-sm text-gray-500">Active tables</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">{stats.activeSessions}</p>
        </div>
      </div>

      {/* Recent orders */}
      <div className="bg-white rounded-xl border border-gray-200">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="font-medium text-gray-900">Recent Orders</h2>
        </div>
        <div className="divide-y divide-gray-50">
          {stats.recentOrders.length === 0 && (
            <p className="px-5 py-8 text-center text-sm text-gray-400">No orders yet.</p>
          )}
          {stats.recentOrders.map(order => (
            <div key={order.id} className="px-5 py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-gray-900">Table {order.tableNumber}</span>
                  <span suppressHydrationWarning className="text-xs text-gray-400">
                    {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5 truncate">{order.items}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-sm font-medium text-gray-900">{fmt(order.total)}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusBadge[order.status] ?? 'bg-gray-100 text-gray-600'}`}>
                  {order.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
