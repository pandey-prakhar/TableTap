import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase.server'
import TablesManager from './TablesManager'

export default async function OwnerTablesPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: restaurant } = await supabase
    .from('restaurants')
    .select('id, slug')
    .eq('owner_id', user.id)
    .single()

  if (!restaurant) redirect('/login')

  const { data: tables } = await supabase
    .from('tables')
    .select('id, table_number, qr_code_token, is_active')
    .eq('restaurant_id', restaurant.id)
    .order('table_number')

  return (
    <TablesManager
      restaurantId={restaurant.id}
      restaurantSlug={restaurant.slug}
      initialTables={tables ?? []}
    />
  )
}
