import { createClient } from '@supabase/supabase-js'
import type { User } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('❌ Missing Supabase environment variables:')
  console.error('   VITE_SUPABASE_URL:', supabaseUrl ? '✓ Set' : '✗ Missing')
  console.error('   VITE_SUPABASE_ANON_KEY:', supabaseAnonKey ? '✓ Set' : '✗ Missing')
  throw new Error('Missing Supabase environment variables. Please check your .env file.')
}

// Regular Supabase client for normal operations (uses anon key)
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

export async function getCurrentUserNetworkAware(): Promise<{ user: User | null; error: any }> {
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine

  if (isOffline) {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
    return {
      user: sessionData?.session?.user ?? null,
      error: sessionError ?? null,
    }
  }

  try {
    const { data: { user }, error } = await supabase.auth.getUser()
    return { user: user ?? null, error }
  } catch (error: any) {
    const isFetchError =
      typeof error?.message === 'string' && error.message.toLowerCase().includes('failed to fetch')
    if (isFetchError) {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      if (sessionData?.session?.user) {
        return { user: sessionData.session.user, error: null }
      }
      return { user: null, error: sessionError ?? error }
    }
    return { user: null, error }
  }
}
