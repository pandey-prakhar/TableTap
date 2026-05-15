import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase.server'
import MenuEditor from './MenuEditor'

export default async function OwnerMenuPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: restaurant } = await supabase
    .from('restaurants')
    .select('id')
    .eq('owner_id', user.id)
    .single()

  if (!restaurant) redirect('/login')

  const [{ data: categories }, { data: items }] = await Promise.all([
    supabase
      .from('menu_categories')
      .select('id, name, sort_order')
      .eq('restaurant_id', restaurant.id)
      .order('sort_order'),
    supabase
      .from('menu_items')
      .select('id, name, description, price, category_id, is_available')
      .eq('restaurant_id', restaurant.id)
      .order('name'),
  ])

  return (
    <MenuEditor
      restaurantId={restaurant.id}
      initialCategories={categories ?? []}
      initialItems={items ?? []}
    />
  )
}
