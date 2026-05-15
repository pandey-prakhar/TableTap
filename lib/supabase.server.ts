// Server-only — DO NOT import this file in any 'use client' component.
// It imports next/headers which is unavailable in the browser bundle.
import { createServerClient as createSSRServerClient, type CookieOptions } from '@supabase/ssr'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import type { Database } from './types'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

/**
 * Server client — for Server Components and Route Handlers.
 * Reads auth cookies so it always carries the correct user session.
 */
// Same @supabase/ssr Schema type-arg mismatch as the browser client — cast to fix.
export async function createServerClient(): Promise<SupabaseClient<Database>> {
  const cookieStore = await cookies()

  const client = createSSRServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // Server Components are read-only for cookies — safe to ignore.
        }
      },
    },
  })
  return client as unknown as SupabaseClient<Database>
}

/**
 * Service role client — bypasses ALL Row Level Security.
 * Use ONLY in API Route Handlers after validating the request.
 * Never import in client components.
 */
export function createServiceClient() {
  if (!supabaseServiceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set')
  }
  return createSupabaseClient<Database>(supabaseUrl, supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
