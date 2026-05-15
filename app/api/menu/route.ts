import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase.server'

/**
 * GET /api/menu?slug=<restaurantSlug>
 * Returns all available menu items grouped by category.
 * No auth required — menu is publicly readable (enforced by RLS policy on menu_items).
 * Called server-side from the customer menu page.
 */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get('slug')

  if (!slug) {
    return NextResponse.json({ error: 'slug required' }, { status: 400 })
  }

  const supabase = createServiceClient()

  const { data: restaurant, error: restError } = await supabase
    .from('restaurants')
    .select('id, name, slug')
    .eq('slug', slug)
    .single()

  if (restError || !restaurant) {
    return NextResponse.json({ error: 'restaurant not found' }, { status: 404 })
  }

  const { data: categories, error: catError } = await supabase
    .from('menu_categories')
    .select(`
      id,
      name,
      sort_order,
      menu_items (
        id,
        name,
        description,
        price,
        image_url,
        is_available
      )
    `)
    .eq('restaurant_id', restaurant.id)
    .order('sort_order', { ascending: true })

  if (catError) {
    return NextResponse.json({ error: 'failed to fetch menu' }, { status: 500 })
  }

  type RawMenuItem = { id: string; name: string; description: string | null; price: number; image_url: string | null; is_available: boolean }

  // Cast required because TypeScript can't resolve embedded join types without
  // Relationships defined in the Database generic — those come from supabase gen types
  // once the project is connected to a real Supabase instance.
  const menu = (categories ?? []).map((cat) => ({
    ...cat,
    menu_items: ((cat.menu_items ?? []) as unknown as RawMenuItem[]).filter((item) => item.is_available),
  }))

  return NextResponse.json({ restaurant, menu })
}
