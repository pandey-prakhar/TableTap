import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './types'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// @supabase/ssr v0.5 passes Schema as the wrong positional argument to SupabaseClient,
// causing all table type lookups to resolve to `never`. Casting to SupabaseClient<Database>
// lets TypeScript use the correct default Schema = Database['public'], which works.
export function createClient(): SupabaseClient<Database> {
  return createBrowserClient<Database>(supabaseUrl, supabaseAnonKey) as unknown as SupabaseClient<Database>
}
