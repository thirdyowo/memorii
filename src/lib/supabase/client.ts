import type { SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const supabaseConfigured = Boolean(url && anonKey)
let clientPromise: Promise<SupabaseClient<any> | null> | null = null

export function getSupabaseClient(): Promise<SupabaseClient<any> | null> {
  if (!supabaseConfigured) return Promise.resolve(null)
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => createClient<any>(url!, anonKey!, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
      global: {
        headers: { 'X-Client-Info': 'memorii-pwa' },
      },
    }))
  }
  return clientPromise
}

export async function requireSupabaseClient(): Promise<SupabaseClient<any>> {
  const client = await getSupabaseClient()
  if (!client) throw new Error('Cloud sync is not configured on this build. You can keep using Memorii offline.')
  return client
}
