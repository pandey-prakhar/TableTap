import { notFound } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase.server'
import MenuClient from './MenuClient'

type Props = {
  params: { restaurantSlug: string; tableId: string }
}

export default async function CustomerMenuPage({ params }: Props) {
  const { restaurantSlug, tableId } = params
  const supabase = createServiceClient()

  const { data: restaurant } = await supabase
    .from('restaurants')
    .select('id, name, slug')
    .eq('slug', restaurantSlug)
    .single()

  if (!restaurant) notFound()

  const { data: table } = await supabase
    .from('tables')
    .select('id, table_number, is_active')
    .eq('id', tableId)
    .eq('restaurant_id', restaurant.id)
    .single()

  if (!table) notFound()

  const { data: session } = await supabase
    .from('table_sessions')
    .select('id')
    .eq('table_id', tableId)
    .eq('status', 'open')
    .maybeSingle()

  const { data: categories } = await supabase
    .from('menu_categories')
    .select('id, name, sort_order')
    .eq('restaurant_id', restaurant.id)
    .order('sort_order')

  const { data: menuItems } = await supabase
    .from('menu_items')
    .select('id, name, description, price, image_url, category_id')
    .eq('restaurant_id', restaurant.id)
    .eq('is_available', true)

  const menu = (categories ?? []).map((cat) => ({
    ...cat,
    items: (menuItems ?? []).filter((item) => item.category_id === cat.id),
  }))

  return (
    <MenuClient
      restaurant={restaurant}
      table={table}
      session={session ?? null}
      menu={menu}
    />
  )
}
