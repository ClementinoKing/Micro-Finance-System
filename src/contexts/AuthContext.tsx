import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { User, AuthSession } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export interface UserProfile {
  id: string
  name: string
  email: string
  role: 'admin' | 'credit_officer' | 'agent'
  credit_officer_loan_type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null
  status: 'active' | 'inactive' | 'suspended'
}

interface AuthContextType {
  user: User | null
  session: AuthSession | null
  userProfile: UserProfile | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: any }>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<{ error: any }>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<AuthSession | null>(null)
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  // Fetch user profile from users table
  const fetchUserProfile = async (userId: string) => {
    try {
      // Ensure we have a valid session before making the request
      const { data: { session: currentSession }, error: sessionError } = await supabase.auth.getSession()
      
      if (sessionError || !currentSession) {
        console.warn('No active session for profile fetch:', sessionError?.message)
        setUserProfile(null)
        return
      }

      // Try using RPC function first (if it exists in your database)
      // This is more secure and bypasses RLS issues
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('get_user_profile', {
          user_id: userId
        })

        if (!rpcError && rpcData && rpcData.length > 0) {
          setUserProfile(rpcData[0] as UserProfile)
          return
        }
        
        // If RPC returns error with 404 status, silently continue to fallback
        if (rpcError && rpcError.code === 'PGRST301') {
          // Function doesn't exist, continue to direct query
        }
      } catch (rpcErr: any) {
        // RPC function might not exist (404), continue to direct query
        // Suppress 404 and function not found errors as they're expected
        const isExpectedError = 
          rpcErr?.code === 'PGRST301' || 
          rpcErr?.code === '42883' || 
          rpcErr?.status === 404 ||
          rpcErr?.message?.includes('function') ||
          rpcErr?.message?.includes('does not exist');
        
        if (!isExpectedError) {
          console.debug('RPC function error:', rpcErr?.message)
        }
      }

      // Fallback: Direct query - ensure session is attached
      // The Supabase client should automatically attach the session token
      const { data, error } = await supabase
        .from('users')
        .select('id, name, email, role, credit_officer_loan_type, status')
        .eq('id', userId)
        .is('deleted_at', null)
        .single()

      if (error) {
        // Check if it's an RLS/authentication issue
        if (error.code === 'PGRST301' || error.message?.includes('Invalid API key') || error.message?.includes('Unauthorized')) {
          console.warn('⚠️ Profile fetch failed due to authentication/RLS issues.')
          console.warn('📋 To fix this, run this SQL in your Supabase SQL Editor:')
          console.warn('   CREATE POLICY "Users can read own profile" ON users FOR SELECT USING (auth.uid() = id);')
          console.warn('   Or use the RPC function from supabase_rpc_function.sql')
        }
        
        // Try fallback: check user metadata (this might also fail with 401)
        try {
          const { data: { user }, error: userError } = await supabase.auth.getUser()
          if (!userError && user?.user_metadata?.role) {
            setUserProfile({
              id: user.id,
              name: user.user_metadata.name || user.email?.split('@')[0] || 'User',
              email: user.email || '',
              role: user.user_metadata.role,
              credit_officer_loan_type: user.user_metadata.credit_officer_loan_type || null,
              status: user.user_metadata.status || 'active',
            })
            return
          }
        } catch (metadataError) {
          // Metadata fetch also failed, continue to null
        }

        setUserProfile(null)
        return
      }

      if (data) {
        setUserProfile(data as UserProfile)
      } else {
        setUserProfile(null)
      }
    } catch (error: any) {
      console.warn('Error fetching user profile:', error?.message || error)
      setUserProfile(null)
    }
  }

  useEffect(() => {
    let mounted = true

    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return
      
      setSession(session)
      setUser(session?.user ?? null)
      
      // Set loading to false immediately after getting session
      // Profile fetch can happen in background
      setLoading(false)
      
      // Fetch profile in background (non-blocking)
      if (session?.user) {
        fetchUserProfile(session.user.id).catch((error) => {
          console.warn('Background profile fetch failed:', error)
        })
      } else {
        setUserProfile(null)
      }
    }).catch((error) => {
      console.error('Error getting session:', error)
      if (mounted) {
        setLoading(false)
      }
    })

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return
      
      setSession(session)
      setUser(session?.user ?? null)
      
      // Set loading to false immediately
      setLoading(false)
      
      // Fetch profile in background (non-blocking)
      if (session?.user) {
        fetchUserProfile(session.user.id).catch((error) => {
          console.warn('Background profile fetch failed:', error)
        })
      } else {
        setUserProfile(null)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      
      if (error) {
        console.error('Sign in error:', {
          message: error.message,
          status: error.status,
          code: error.code,
        })
      }
      
      return { error }
    } catch (err: any) {
      console.error('Sign in exception:', err)
      return { 
        error: { 
          message: err?.message || 'An unexpected error occurred during sign in',
          status: err?.status || 500
        } 
      }
    }
  }

  const signOut = async () => {
    await supabase.auth.signOut()
    setUserProfile(null)
  }

  const resetPassword = async (email: string) => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      
      if (error) {
        console.error('Password reset error:', {
          message: error.message,
          status: error.status,
          code: error.code,
        })
      }
      
      return { error }
    } catch (err: any) {
      console.error('Password reset exception:', err)
      return { 
        error: { 
          message: err?.message || 'An unexpected error occurred during password reset',
          status: err?.status || 500
        } 
      }
    }
  }

  const value = {
    user,
    session,
    userProfile,
    loading,
    signIn,
    signOut,
    resetPassword,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

