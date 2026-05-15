'use client'

import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase'  // used only for Realtime subscription
import type { OrderStatus } from '@/lib/types'

type OrderItem = {
  id: string
  quantity: number
  unit_price: number
  notes: string | null
  menu_item: { name: string } | null
}

type Order = {
  id: string
  status: OrderStatus
  created_at: string
  session_id: string
  restaurant_id: string
  table_number: string
  items: OrderItem[]
}

const STATUS_FLOW: Record<OrderStatus, OrderStatus | null> = {
  pending: 'confirmed',
  confirmed: 'ready',
  ready: 'served',
  served: null,
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'New',
  confirmed: 'Preparing',
  ready: 'Ready',
  served: 'Served',
}

const STATUS_COLORS: Record<OrderStatus, string> = {
  pending: 'bg-red-50 border-red-300',
  confirmed: 'bg-amber-50 border-amber-300',
  ready: 'bg-green-50 border-green-300',
  served: 'bg-gray-50 border-gray-200',
}

const STATUS_BADGE: Record<OrderStatus, string> = {
  pending: 'bg-red-100 text-red-700',
  confirmed: 'bg-amber-100 text-amber-700',
  ready: 'bg-green-100 text-green-700',
  served: 'bg-gray-100 text-gray-500',
}

function elapsed(createdAt: string): string {
  const secs = Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000)
  if (secs < 60) return `${secs}s`
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m`
  return `${Math.floor(mins / 60)}h ${mins % 60}m`
}

function ElapsedTimer({ createdAt }: { createdAt: string }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 10000)
    return () => clearInterval(id)
  }, [])
  return <span>{elapsed(createdAt)}</span>
}

export default function KitchenDisplayPage() {
  const [restaurantId, setRestaurantId] = useState<string | null>(null)
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState<string | null>(null)

  // Read restaurantId from URL on mount (?restaurantId=xxx)
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('restaurantId')
    setRestaurantId(id)
  }, [])

  const fetchOrders = useCallback(async (rid: string) => {
    const res = await fetch(`/api/orders?restaurantId=${rid}`)
    const json = await res.json()

    // The orders API already joins table_session → table via nested select.
    // We cast to any here because the nested join shape isn't in our hand-written
    // Database type — it will be once supabase gen types is run against the real project.
    const enriched: Order[] = (json.orders ?? []).map((order: any) => ({
      id: order.id,
      status: order.status as OrderStatus,
      created_at: order.created_at,
      session_id: order.session_id,
      restaurant_id: order.restaurant_id,
      table_number: order.table_session?.table?.table_number ?? '—',
      items: (order.order_items ?? []).map((oi: any) => ({
        id: oi.id,
        quantity: oi.quantity,
        unit_price: oi.unit_price,
        notes: oi.notes,
        menu_item: oi.menu_item,
      })),
    }))

    setOrders(enriched)
    setLoading(false)
  }, [])

  // Initial fetch + Realtime subscription
  useEffect(() => {
    if (!restaurantId) return

    fetchOrders(restaurantId)

    const supabase = createClient()
    const channel = supabase
      .channel(`kitchen-orders-${restaurantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        () => {
          // Re-fetch on any order change (insert, update)
          fetchOrders(restaurantId)
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [restaurantId, fetchOrders])

  async function advance(orderId: string, nextStatus: OrderStatus) {
    setUpdating(orderId)
    try {
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, status: nextStatus }),
      })
      if (res.ok) {
        setOrders((prev) =>
          prev.map((o) => o.id === orderId ? { ...o, status: nextStatus } : o)
        )
      }
    } finally {
      setUpdating(null)
    }
  }

  if (!restaurantId) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center text-white">
          <p className="text-xl font-bold mb-2">Kitchen Display</p>
          <p className="text-gray-400 text-sm">
            Open this page with{' '}
            <code className="bg-gray-700 px-2 py-0.5 rounded">?restaurantId=YOUR_ID</code>
          </p>
        </div>
      </div>
    )
  }

  const active = orders.filter((o) => o.status !== 'served')
  const done = orders.filter((o) => o.status === 'served').slice(0, 5)

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      {/* Header */}
      <header className="bg-gray-800 border-b border-gray-700 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Kitchen Display</h1>
          <p className="text-gray-400 text-xs mt-0.5">Live — updates automatically</p>
        </div>
        <div className="flex gap-4 text-sm">
          {(['pending', 'confirmed', 'ready'] as OrderStatus[]).map((s) => {
            const count = orders.filter((o) => o.status === s).length
            return (
              <div key={s} className="text-center">
                <p className={`text-lg font-bold ${s === 'pending' ? 'text-red-400' : s === 'confirmed' ? 'text-amber-400' : 'text-green-400'}`}>
                  {count}
                </p>
                <p className="text-gray-400 text-xs">{STATUS_LABEL[s]}</p>
              </div>
            )
          })}
        </div>
      </header>

      <main className="p-6">
        {loading && (
          <div className="flex items-center justify-center py-24">
            <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {!loading && active.length === 0 && (
          <div className="text-center py-24 text-gray-500">
            <p className="text-4xl mb-3">✅</p>
            <p className="text-lg font-medium">All caught up!</p>
            <p className="text-sm">No active orders right now</p>
          </div>
        )}

        {/* Active orders grid */}
        {active.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-8">
            {active.map((order) => {
              const next = STATUS_FLOW[order.status]
              return (
                <div
                  key={order.id}
                  className={`rounded-xl border-2 p-4 ${STATUS_COLORS[order.status]}`}
                >
                  {/* Card header */}
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <span className="text-xl font-black text-gray-900">Table {order.table_number}</span>
                    </div>
                    <div className="text-right">
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${STATUS_BADGE[order.status]}`}>
                        {STATUS_LABEL[order.status]}
                      </span>
                      <p className="text-xs text-gray-500 mt-1">
                        <ElapsedTimer createdAt={order.created_at} /> ago
                      </p>
                    </div>
                  </div>

                  {/* Items */}
                  <ul className="space-y-1.5 mb-4">
                    {order.items.map((item) => (
                      <li key={item.id} className="flex items-start gap-2">
                        <span className="text-gray-900 font-bold text-sm min-w-[20px]">{item.quantity}×</span>
                        <div>
                          <span className="text-gray-800 text-sm">{item.menu_item?.name ?? 'Unknown item'}</span>
                          {item.notes && (
                            <p className="text-xs text-gray-500 italic">Note: {item.notes}</p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Action button */}
                  {next && (
                    <button
                      onClick={() => advance(order.id, next)}
                      disabled={updating === order.id}
                      className={`w-full py-2 rounded-lg text-sm font-bold transition-colors disabled:opacity-50
                        ${order.status === 'pending' ? 'bg-amber-500 hover:bg-amber-600 text-white' : ''}
                        ${order.status === 'confirmed' ? 'bg-green-500 hover:bg-green-600 text-white' : ''}
                        ${order.status === 'ready' ? 'bg-gray-500 hover:bg-gray-600 text-white' : ''}
                      `}
                    >
                      {updating === order.id
                        ? 'Updating…'
                        : order.status === 'pending' ? '→ Start Preparing'
                        : order.status === 'confirmed' ? '→ Mark Ready'
                        : '→ Mark Served'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Recently served (dimmed) */}
        {done.length > 0 && (
          <div>
            <p className="text-gray-500 text-xs font-medium uppercase tracking-wider mb-3">Recently Served</p>
            <div className="flex gap-3 flex-wrap">
              {done.map((order) => (
                <div key={order.id} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-xs text-gray-500">
                  Table {order.table_number} · {order.items.length} item{order.items.length > 1 ? 's' : ''}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
