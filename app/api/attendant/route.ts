import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase.server'

/**
 * GET /api/attendant?restaurantId=<id>
 * Returns all pending calls (attendant + bill) for a restaurant.
 * Used by the owner dashboard live panel.
 */
export async function GET(request: NextRequest) {
  const restaurantId = request.nextUrl.searchParams.get('restaurantId')
  if (!restaurantId) {
    return NextResponse.json({ error: 'restaurantId required' }, { status: 400 })
  }

  const supabase = createServiceClient()

  const { data: calls, error } = await supabase
    .from('attendant_calls')
    .select('id, request_type, status, created_at, table_id, tables(table_number)')
    .eq('restaurant_id', restaurantId)
    .eq('status', 'pending')
    .order('created_at', { ascending: true })

  if (error) {
    return NextResponse.json({ error: 'failed to fetch calls' }, { status: 500 })
  }

  return NextResponse.json({ calls })
}

/**
 * POST /api/attendant
 * Body: { sessionId, restaurantId, tableId, requestType? }
 * requestType: 'attendant' (default) | 'bill'
 */
export async function POST(request: NextRequest) {
  const body = await request.json()
  const { sessionId, restaurantId, tableId, requestType = 'attendant' } = body

  if (!sessionId || !restaurantId || !tableId) {
    return NextResponse.json({ error: 'missing required fields' }, { status: 400 })
  }

  if (!['attendant', 'bill'].includes(requestType)) {
    return NextResponse.json({ error: 'invalid requestType' }, { status: 400 })
  }

  const supabase = createServiceClient()

  const { data, error } = await supabase
    .from('attendant_calls')
    .insert({
      session_id: sessionId,
      restaurant_id: restaurantId,
      table_id: tableId,
      status: 'pending',
      request_type: requestType,
    })
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: 'failed to create call' }, { status: 500 })
  }

  // Close the session immediately when the customer requests the bill.
  // Table becomes idle so staff know it's ready to be cleared for the next guest.
  if (requestType === 'bill') {
    await supabase
      .from('table_sessions')
      .update({ status: 'closed', closed_at: new Date().toISOString() })
      .eq('id', sessionId)
  }

  return NextResponse.json({ call: data }, { status: 201 })
}

/**
 * PATCH /api/attendant
 * Body: { callId }
 * Marks a call as resolved. Called by owner dashboard.
 */
export async function PATCH(request: NextRequest) {
  const body = await request.json()
  const { callId } = body

  if (!callId) {
    return NextResponse.json({ error: 'callId required' }, { status: 400 })
  }

  const supabase = createServiceClient()

  const { data, error } = await supabase
    .from('attendant_calls')
    .update({ status: 'resolved' })
    .eq('id', callId)
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: 'failed to resolve call' }, { status: 500 })
  }

  return NextResponse.json({ call: data })
}
