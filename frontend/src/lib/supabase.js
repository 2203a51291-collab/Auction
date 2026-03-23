import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const hasSupabaseAuthConfig = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase = hasSupabaseAuthConfig
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null

export function mapSupabaseUser(user) {
  if (!user) return null

  const fallbackName = user.email ? user.email.split('@')[0] : 'User'

  return {
    userId: user.id,
    name: user.user_metadata?.name || user.user_metadata?.full_name || fallbackName,
    email: user.email || '',
    image: user.user_metadata?.avatar_url || ''
  }
}
