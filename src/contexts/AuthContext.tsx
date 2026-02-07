import { createContext, useContext, useEffect, useState, useRef, type ReactNode } from 'react'
import type { User, AuthSession } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export interface UserProfile {
  id: string
  name: string
  email: string
  role: 'admin' | 'credit_officer'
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
  const profileFetchInFlight = useRef(false)
  const rpcUnavailable = useRef(false)

  // Fetch user profile from users table (single-flight, avoids 404/429 spam)
  const fetchUserProfile = async (userId: string) => {
    if (profileFetchInFlight.current) return
    profileFetchInFlight.current = true
    try {
      const { data: { session: currentSession }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !currentSession) {
        setUserProfile(null)
        return
      }

      // Try RPC only if we haven't already seen 404 (avoids repeated 404s on other devices)
      if (!rpcUnavailable.current) {
        const { data: rpcData, error: rpcError } = await supabase.rpc('get_user_profile', {
          user_id: userId,
        })
        const isRpcNotFound =
          rpcError &&
          ((rpcError as { status?: number }).status === 404 ||
            rpcError.code === 'PGRST301' ||
            rpcError.message?.includes('function') ||
            rpcError.message?.includes('does not exist'))
        if (isRpcNotFound) {
          rpcUnavailable.current = true
        }
        if (!rpcError && rpcData && rpcData.length > 0) {
          setUserProfile(rpcData[0] as UserProfile)
          return
        }
        if (rpcError && !isRpcNotFound) {
          setUserProfile(null)
          return
        }
      }

      // Fallback: direct query (requires RLS: "Users can read own profile" or run migrations/supabase_rpc_function.sql)
      const { data, error } = await supabase
        .from('users')
        .select('id, name, email, role, credit_officer_loan_type, status')
        .eq('id', userId)
        .is('deleted_at', null)
        .single()

      if (error) {
        try {
          const { data: { user: authUser }, error: userError } = await supabase.auth.getUser()
          if (!userError && authUser?.user_metadata?.role) {
            setUserProfile({
              id: authUser.id,
              name: authUser.user_metadata.name || authUser.email?.split('@')[0] || 'User',
              email: authUser.email || '',
              role: authUser.user_metadata.role,
              credit_officer_loan_type: authUser.user_metadata.credit_officer_loan_type ?? null,
              status: authUser.user_metadata.status || 'active',
            })
            return
          }
        } catch {
          // ignore
        }
        setUserProfile(null)
        return
      }

      if (data) {
        setUserProfile(data as UserProfile)
      } else {
        setUserProfile(null)
      }
    } catch (_err) {
      setUserProfile(null)
    } finally {
      profileFetchInFlight.current = false
    }
  }

  const lastFetchedUserId = useRef<string | null>(null)

  useEffect(() => {
    let mounted = true

    const applySession = (session: AuthSession | null) => {
      if (!mounted) return
      setSession(session)
      setUser(session?.user ?? null)
      setLoading(false)
      if (!session?.user) {
        setUserProfile(null)
        lastFetchedUserId.current = null
        return
      }
      const uid = session.user.id
      // Only fetch when user id changed (avoids 429 from repeated fetches on token refresh)
      if (lastFetchedUserId.current !== uid) {
        lastFetchedUserId.current = uid
        fetchUserProfile(uid).catch(() => {})
      }
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      applySession(session)
    }).catch(() => {
      if (mounted) setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      applySession(session)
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

