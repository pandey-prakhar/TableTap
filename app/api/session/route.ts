import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase.server'

/**
 * GET /api/session?token=<qr_code_token>
 * Validates a QR token and returns the active session + restaurant slug.
 * Called when a customer scans the QR code.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')

  if (!token) {
    return NextResponse.json({ error: 'token required' }, { status: 400 })
  }

  const supabase = createServiceClient()

  const { data: table, error } = await supabase
    .from('tables')
    .select('id, restaurant_id, table_number, is_active, restaurants(slug)')
    .eq('qr_code_token', token)
    .single()

  if (error || !table) {
    return NextResponse.json({ error: 'invalid token' }, { status: 404 })
  }

  if (!table.is_active) {
    return NextResponse.json({ error: 'table is not active' }, { status: 403 })
  }

  const { data: session } = await supabase
    .from('table_sessions')
    .select('id, status')
    .eq('table_id', table.id)
    .eq('status', 'open')
    .maybeSingle()

  return NextResponse.json({ table, session })
}

/**
 * POST /api/session
 * Body: { tableId: string }
 * Creates (or returns existing) open session for a table.
 * Called by the attendant when activating a table.
 * Uses service role — only callable server-side, not exposed to customers directly.
 */
export async function POST(request: NextRequest) {
  const body = await request.json()
  const { tableId } = body

  if (!tableId) {
    return NextResponse.json({ error: 'tableId required' }, { status: 400 })
  }

  const supabase = createServiceClient()

  const { data: table, error: tableError } = await supabase
    .from('tables')
    .select('id, restaurant_id, is_active')
    .eq('id', tableId)
    .single()

  if (tableError || !table) {
    return NextResponse.json({ error: 'table not found' }, { status: 404 })
  }

  if (!table.is_active) {
    return NextResponse.json({ error: 'table is not active' }, { status: 403 })
  }

  // Return existing open session if one exists (idempotent)
  const { data: existing } = await supabase
    .from('table_sessions')
    .select('*')
    .eq('table_id', tableId)
    .eq('status', 'open')
    .maybeSingle()

  if (existing) {
    return NextResponse.json({ session: existing })
  }

  const { data: session, error } = await supabase
    .from('table_sessions')
    .insert({
      table_id: tableId,
      restaurant_id: table.restaurant_id,
      status: 'open',
    })
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: 'failed to create session' }, { status: 500 })
  }

  return NextResponse.json({ session }, { status: 201 })
}
