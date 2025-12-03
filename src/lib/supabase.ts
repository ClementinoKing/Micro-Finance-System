import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
const supabaseServiceRoleKey = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('❌ Missing Supabase environment variables:')
  console.error('   VITE_SUPABASE_URL:', supabaseUrl ? '✓ Set' : '✗ Missing')
  console.error('   VITE_SUPABASE_ANON_KEY:', supabaseAnonKey ? '✓ Set' : '✗ Missing')
  throw new Error('Missing Supabase environment variables. Please check your .env file.')
}

// Log configuration in development (without exposing keys)
if (import.meta.env.DEV) {
  console.log('🔧 Supabase Configuration:')
  console.log('   URL:', supabaseUrl)
  console.log('   Anon Key:', supabaseAnonKey ? `${supabaseAnonKey.substring(0, 20)}...` : 'Missing')
}

// Regular Supabase client for normal operations (uses anon key)
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Memory storage implementation to avoid conflicts with regular client
const memoryStorage: Storage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  clear: () => {},
  get length() {
    return 0
  },
  key: () => null,
}

// Admin client for user management operations (uses service role key)
// WARNING: Service role key bypasses Row Level Security (RLS)
// In production, this should ideally be used only in serverless functions/backend
// For now, it's acceptable for admin tools, but consider moving to backend for production
export const supabaseAdmin = supabaseServiceRoleKey
  ? createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        storageKey: 'sb-admin-auth-token', // Use different storage key to avoid conflicts
        storage: memoryStorage, // Use memory storage to avoid localStorage conflicts
      },
      global: {
        headers: {
          'x-client-info': 'supabase-admin-client',
        },
      },
    })
  : null

