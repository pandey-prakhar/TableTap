import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase.server'

/**
 * GET /api/orders?sessionId=<id>
 * Returns all orders (with items) for a session.
 * Used by customer to see order status, and by kitchen display.
 */
export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get('sessionId')
  const restaurantId = request.nextUrl.searchParams.get('restaurantId')

  if (!sessionId && !restaurantId) {
    return NextResponse.json({ error: 'sessionId or restaurantId required' }, { status: 400 })
  }

  const supabase = createServiceClient()

  let query = supabase
    .from('orders')
    .select(`
      *,
      order_items (
        *,
        menu_item:menu_items ( name, price )
      ),
      table_session:table_sessions (
        table:tables ( table_number )
      )
    `)
    .order('created_at', { ascending: false })

  if (sessionId) {
    query = query.eq('session_id', sessionId)
  }

  if (restaurantId) {
    query = query.eq('restaurant_id', restaurantId)
    // Kitchen display: only active orders
    query = query.in('status', ['pending', 'confirmed', 'ready'])
  }

  const { data: orders, error } = await query

  if (error) {
    return NextResponse.json({ error: 'failed to fetch orders' }, { status: 500 })
  }

  return NextResponse.json({ orders })
}

/**
 * POST /api/orders
 * Body: { sessionId, restaurantId, items: [{ menuItemId, quantity, notes? }] }
 * Places a new order within a session. Uses a transaction-like approach:
 * insert order then order_items. Service role bypasses RLS.
 */
export async function POST(request: NextRequest) {
  const body = await request.json()
  const { sessionId, restaurantId, items } = body

  if (!sessionId || !restaurantId || !items?.length) {
    return NextResponse.json({ error: 'sessionId, restaurantId, and items required' }, { status: 400 })
  }

  const supabase = createServiceClient()

  // Verify session is still open
  const { data: session, error: sessionError } = await supabase
    .from('table_sessions')
    .select('id, status')
    .eq('id', sessionId)
    .eq('status', 'open')
    .single()

  if (sessionError || !session) {
    return NextResponse.json({ error: 'session not found or already closed' }, { status: 404 })
  }

  // Fetch current prices for all menu items to snapshot them
  const menuItemIds: string[] = items.map((i: { menuItemId: string }) => i.menuItemId)

  const { data: menuItems, error: menuError } = await supabase
    .from('menu_items')
    .select('id, price, is_available')
    .in('id', menuItemIds)
    .eq('restaurant_id', restaurantId)

  if (menuError || !menuItems) {
    return NextResponse.json({ error: 'failed to fetch menu items' }, { status: 500 })
  }

  const unavailable = menuItems.filter((m) => !m.is_available)
  if (unavailable.length > 0) {
    return NextResponse.json({ error: 'some items are unavailable', items: unavailable }, { status: 422 })
  }

  const priceMap = Object.fromEntries(menuItems.map((m) => [m.id, m.price]))

  // Create the order
  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert({ session_id: sessionId, restaurant_id: restaurantId, status: 'pending' })
    .select()
    .single()

  if (orderError || !order) {
    return NextResponse.json({ error: 'failed to create order' }, { status: 500 })
  }

  // Insert line items with snapshotted prices
  const orderItems = items.map((item: { menuItemId: string; quantity: number; notes?: string }) => ({
    order_id: order.id,
    menu_item_id: item.menuItemId,
    quantity: item.quantity,
    unit_price: priceMap[item.menuItemId],
    notes: item.notes ?? null,
  }))

  const { error: itemsError } = await supabase.from('order_items').insert(orderItems)

  if (itemsError) {
    // Roll back: delete the order we just created
    await supabase.from('orders').delete().eq('id', order.id)
    return NextResponse.json({ error: 'failed to create order items' }, { status: 500 })
  }

  return NextResponse.json({ order }, { status: 201 })
}

/**
 * PATCH /api/orders
 * Body: { orderId, status }
 * Updates order status. Called by kitchen display.
 */
export async function PATCH(request: NextRequest) {
  const body = await request.json()
  const { orderId, status } = body

  const allowed = ['pending', 'confirmed', 'ready', 'served']
  if (!orderId || !allowed.includes(status)) {
    return NextResponse.json({ error: 'orderId and valid status required' }, { status: 400 })
  }

  const supabase = createServiceClient()

  const { data, error } = await supabase
    .from('orders')
    .update({ status })
    .eq('id', orderId)
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: 'failed to update order' }, { status: 500 })
  }

  return NextResponse.json({ order: data })
}
