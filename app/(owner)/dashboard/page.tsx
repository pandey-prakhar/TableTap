import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase.server'
import AttendantCallsPanel from './AttendantCallsPanel'
import DashboardLive from './DashboardLive'

type RawOrderItem = { quantity: number; unit_price: number }
type RawRecentItem = { quantity: number; unit_price: number; menu_item: { name: string } | null }
type RawRecentOrder = {
  id: string
  status: string
  created_at: string
  order_items: RawRecentItem[]
  table_session: { table: { table_number: string } | null } | null
}

export default async function OwnerDashboardPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: restaurant } = await supabase
    .from('restaurants')
    .select('id')
    .eq('owner_id', user.id)
    .single()

  if (!restaurant) redirect('/login')

  const rid = restaurant.id
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)

  // Initial data fetch — passed to DashboardLive so the page renders without flicker.
  // DashboardLive then takes over with Realtime after hydration.
  const [
    { data: todayOrders },
    { count: activeSessions },
    { data: recentOrders },
  ] = await Promise.all([
    supabase
      .from('orders')
      .select('id, order_items(quantity, unit_price)')
      .eq('restaurant_id', rid)
      .gte('created_at', todayStart.toISOString()),
    supabase
      .from('table_sessions')
      .select('*', { count: 'exact', head: true })
      .eq('restaurant_id', rid)
      .eq('status', 'open'),
    supabase
      .from('orders')
      .select(`
        id, status, created_at,
        order_items(quantity, unit_price, menu_item:menu_items(name)),
        table_session:table_sessions(table:tables(table_number))
      `)
      .eq('restaurant_id', rid)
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

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-gray-900">Dashboard</h1>
      <AttendantCallsPanel restaurantId={rid} />
      <DashboardLive
        restaurantId={rid}
        initial={{ orderCount, revenue, activeSessions: activeSessions ?? 0, recentOrders: recent }}
      />
    </div>
  )
}
