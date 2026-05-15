import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase.server'

type RawOrderItem = { quantity: number; unit_price: number }
type RawRecentItem = { quantity: number; unit_price: number; menu_item: { name: string } | null }
type RawRecentOrder = {
  id: string
  status: string
  created_at: string
  order_items: RawRecentItem[]
  table_session: { table: { table_number: string } | null } | null
}

/**
 * GET /api/owner/stats?restaurantId=<id>
 * Returns today's order count, revenue, active sessions, and recent 8 orders.
 * Used by the DashboardLive client component.
 */
export async function GET(request: NextRequest) {
  const restaurantId = request.nextUrl.searchParams.get('restaurantId')
  if (!restaurantId) {
    return NextResponse.json({ error: 'restaurantId required' }, { status: 400 })
  }

  const supabase = createServiceClient()

  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)

  const [
    { data: todayOrders },
    { count: activeSessions },
    { data: recentOrders },
  ] = await Promise.all([
    supabase
      .from('orders')
      .select('id, order_items(quantity, unit_price)')
      .eq('restaurant_id', restaurantId)
      .gte('created_at', todayStart.toISOString()),
    supabase
      .from('table_sessions')
      .select('*', { count: 'exact', head: true })
      .eq('restaurant_id', restaurantId)
      .eq('status', 'open'),
    supabase
      .from('orders')
      .select(`
        id, status, created_at,
        order_items(quantity, unit_price, menu_item:menu_items(name)),
        table_session:table_sessions(table:tables(table_number))
      `)
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false })
      .limit(8),
  ])

  const orderCount = todayOrders?.length ?? 0
  const revenue = (todayOrders as unknown as { order_items: RawOrderItem[] }[] ?? [])
    .reduce((sum, o) => sum + o.order_items.reduce((s, i) => s + i.quantity * i.unit_price, 0), 0)

  const recent = (recentOrders as unknown as RawRecentOrder[] ?? []).map(o => ({
    id: o.id,
    status: o.status,
    created_at: o.created_at,
    tableNumber: o.table_session?.table?.table_number ?? '?',
    total: o.order_items.reduce((s, i) => s + i.quantity * i.unit_price, 0),
    items: o.order_items.map(i => `${i.menu_item?.name ?? '?'} ×${i.quantity}`).join(', '),
  }))

  return NextResponse.json({ orderCount, revenue, activeSessions: activeSessions ?? 0, recentOrders: recent })
}
