import { createContext, useContext, useEffect, useState, useRef, type ReactNode } from 'react'
import type { User, AuthSession } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export interface UserProfile {
  id: string
  name: string
  email: string
  role: 'super_admin' | 'admin' | 'credit_officer' | 'head_of_credit'
  credit_officer_loan_type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null
  status: 'active' | 'inactive' | 'suspended'
}

interface AuthContextType {
  user: User | null
  session: AuthSession | null
  userProfile: UserProfile | null
  loading: boolean
  profileLoading: boolean
  mfaRequired: boolean
  signIn: (email: string, password: string) => Promise<{ error: any; needsMfa?: boolean }>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<{ error: any }>
  refreshMfaState: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)
const PROFILE_CACHE_KEY_PREFIX = 'pf_user_profile_cache:'
const PREFERENCES_CACHE_KEY_PREFIX = 'settings_preferences_cache_v3:'
const DEFAULT_SESSION_TIMEOUT_MINUTES = 30
const MIN_SESSION_TIMEOUT_MINUTES = 5
const MAX_SESSION_TIMEOUT_MINUTES = 480

function profileCacheKey(userId: string): string {
  return `${PROFILE_CACHE_KEY_PREFIX}${userId}`
}

function readCachedProfile(userId: string): UserProfile | null {
  try {
    const raw = localStorage.getItem(profileCacheKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as UserProfile
    if (!parsed?.id || parsed.id !== userId) return null
    return parsed
  } catch {
    return null
  }
}

function writeCachedProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(profileCacheKey(profile.id), JSON.stringify(profile))
  } catch {
    // Ignore storage failures.
  }
}

function clearCachedProfile(userId?: string): void {
  try {
    if (userId) {
      localStorage.removeItem(profileCacheKey(userId))
      return
    }
    Object.keys(localStorage)
      .filter((key) => key.startsWith(PROFILE_CACHE_KEY_PREFIX))
      .forEach((key) => localStorage.removeItem(key))
  } catch {
    // Ignore storage failures.
  }
}

function normalizeSessionTimeoutMinutes(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return DEFAULT_SESSION_TIMEOUT_MINUTES
  return Math.min(MAX_SESSION_TIMEOUT_MINUTES, Math.max(MIN_SESSION_TIMEOUT_MINUTES, Math.round(parsed)))
}

function readCachedSessionTimeoutMinutes(userId: string): number | null {
  try {
    const raw = localStorage.getItem(`${PREFERENCES_CACHE_KEY_PREFIX}${userId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { sessionTimeoutMinutes?: number }
    if (parsed.sessionTimeoutMinutes == null) return null
    return normalizeSessionTimeoutMinutes(parsed.sessionTimeoutMinutes)
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<AuthSession | null>(null)
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [mfaRequired, setMfaRequired] = useState(false)
  const [loading, setLoading] = useState(true)
  const profileFetchInFlight = useRef(false)
  const lastOfflineAtRef = useRef<number>(0)
  const inactivityTimerRef = useRef<number | null>(null)
  const inactivitySignOutInFlightRef = useRef(false)
  const sessionTimeoutMinutesRef = useRef<number>(DEFAULT_SESSION_TIMEOUT_MINUTES)

  const clearInactivityTimer = () => {
    if (inactivityTimerRef.current !== null) {
      window.clearTimeout(inactivityTimerRef.current)
      inactivityTimerRef.current = null
    }
  }

  const resetInactivityTimer = () => {
    if (!session?.user) return
    clearInactivityTimer()
    inactivityTimerRef.current = window.setTimeout(() => {
      if (inactivitySignOutInFlightRef.current) return
      inactivitySignOutInFlightRef.current = true
      signOut()
        .catch(() => {})
        .finally(() => {
          inactivitySignOutInFlightRef.current = false
        })
    }, sessionTimeoutMinutesRef.current * 60 * 1000)
  }

  const loadSessionTimeoutMinutes = async (userId: string): Promise<number> => {
    const cachedTimeout = readCachedSessionTimeoutMinutes(userId)
    if (cachedTimeout !== null) {
      return cachedTimeout
    }

    const { data, error } = await supabase.rpc('get_user_preferences')
    if (!error && data) {
      return normalizeSessionTimeoutMinutes((data as { session_timeout_minutes?: number }).session_timeout_minutes)
    }

    const { data: tableData } = await supabase
      .from('user_preferences')
      .select('session_timeout_minutes')
      .eq('user_id', userId)
      .maybeSingle()

    return normalizeSessionTimeoutMinutes((tableData as { session_timeout_minutes?: number } | null)?.session_timeout_minutes)
  }

  // Fetch user profile from users table (single-flight, avoids duplicate requests)
  const fetchUserProfile = async (userId: string) => {
    // Avoid noisy auth/profile network calls while offline.
    if (typeof navigator !== 'undefined' && !navigator.onLine) return

    if (profileFetchInFlight.current) return
    setProfileLoading(true)
    profileFetchInFlight.current = true
    try {
      const { data: { session: currentSession }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !currentSession) {
        setUserProfile(null)
        clearCachedProfile(userId)
        return
      }

      // Read profile directly to avoid RPC mismatches across environments.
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
            const fallbackProfile: UserProfile = {
              id: authUser.id,
              name: authUser.user_metadata.name || authUser.email?.split('@')[0] || 'User',
              email: authUser.email || '',
              role: authUser.user_metadata.role,
              credit_officer_loan_type: authUser.user_metadata.credit_officer_loan_type ?? null,
              status: authUser.user_metadata.status || 'active',
            }
            setUserProfile(fallbackProfile)
            writeCachedProfile(fallbackProfile)
            return
          }
        } catch {
          // ignore
        }
        setUserProfile(null)
        return
      }

      if (data) {
        const profile = data as UserProfile
        setUserProfile(profile)
        writeCachedProfile(profile)
      } else {
        setUserProfile(null)
        clearCachedProfile(userId)
      }
    } catch (_err) {
      setUserProfile(null)
    } finally {
      profileFetchInFlight.current = false
      setProfileLoading(false)
    }
  }

  const lastFetchedUserId = useRef<string | null>(null)

  const readMfaRequirement = async (): Promise<boolean> => {
    try {
      const [{ data: factorsData, error: factorsError }, { data: aalData, error: aalError }] = await Promise.all([
        supabase.auth.mfa.listFactors(),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      ])

      if (factorsError || aalError) {
        return false
      }

      const verifiedTotpCount = (factorsData?.totp ?? []).filter((factor: any) => factor?.status === 'verified').length
      const currentLevel = aalData?.currentLevel ?? null
      const nextLevel = aalData?.nextLevel ?? null
      return verifiedTotpCount > 0 && nextLevel === 'aal2' && currentLevel !== 'aal2'
    } catch {
      return false
    }
  }

  const refreshMfaState = async () => {
    const required = await readMfaRequirement()
    setMfaRequired(required)
  }

  useEffect(() => {
    let mounted = true

    const suppressOfflineAuthRejection = (event: PromiseRejectionEvent) => {
      const now = Date.now()
      const recentlyOffline = now - lastOfflineAtRef.current < 15_000
      const isOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false

      const reason = event.reason as { message?: string; stack?: string } | undefined
      const message = reason?.message || ''
      const stack = reason?.stack || ''
      const isNetworkFetchError = typeof message === 'string' && message.toLowerCase().includes('failed to fetch')
      const isSupabaseAuthContext =
        typeof stack === 'string' &&
        (stack.includes('GoTrueClient') || stack.includes('auth/v1/user'))

      if (isNetworkFetchError && isSupabaseAuthContext && (isOffline || recentlyOffline)) {
        event.preventDefault()
      }
    }

    const handleOffline = () => {
      lastOfflineAtRef.current = Date.now()
      supabase.auth.stopAutoRefresh()
    }

    const handleOnline = () => {
      supabase.auth.startAutoRefresh()
    }

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)
    window.addEventListener('unhandledrejection', suppressOfflineAuthRejection)

    const applySession = (session: AuthSession | null) => {
      if (!mounted) return
      setSession(session)
      setUser(session?.user ?? null)
      setLoading(false)
      if (!session?.user) {
        setUserProfile(null)
        setProfileLoading(false)
        setMfaRequired(false)
        clearCachedProfile()
        lastFetchedUserId.current = null
        return
      }
      const uid = session.user.id
      const cachedProfile = readCachedProfile(uid)
      if (cachedProfile) {
        setUserProfile(cachedProfile)
        setProfileLoading(false)
      } else {
        setProfileLoading(true)
      }
      readMfaRequirement().then((required) => {
        if (mounted) setMfaRequired(required)
      })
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
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('unhandledrejection', suppressOfflineAuthRejection)
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session?.user) {
      clearInactivityTimer()
      return
    }

    let cancelled = false
    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'keydown',
      'click',
      'scroll',
      'touchstart',
    ]

    const handleActivity = () => {
      if (cancelled) return
      resetInactivityTimer()
    }

    activityEvents.forEach((eventName) => {
      window.addEventListener(eventName, handleActivity, { passive: true })
    })

    // Start timer immediately, then refresh value from preferences.
    sessionTimeoutMinutesRef.current = DEFAULT_SESSION_TIMEOUT_MINUTES
    resetInactivityTimer()

    loadSessionTimeoutMinutes(session.user.id)
      .then((minutes) => {
        if (cancelled) return
        sessionTimeoutMinutesRef.current = normalizeSessionTimeoutMinutes(minutes)
        resetInactivityTimer()
      })
      .catch(() => {})

    return () => {
      cancelled = true
      clearInactivityTimer()
      activityEvents.forEach((eventName) => {
        window.removeEventListener(eventName, handleActivity)
      })
    }
  }, [session?.user?.id])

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
      
      if (error) {
        return { error, needsMfa: false }
      }

      const needsMfa = await readMfaRequirement()
      setMfaRequired(needsMfa)

      return { error: null, needsMfa }
    } catch (err: any) {
      console.error('Sign in exception:', err)
      return { 
        error: { 
          message: err?.message || 'An unexpected error occurred during sign in',
          status: err?.status || 500
        },
        needsMfa: false,
      }
    }
  }

  const signOut = async () => {
    const currentUserId = user?.id
    await supabase.auth.signOut()
    clearCachedProfile(currentUserId)
    setUserProfile(null)
    setProfileLoading(false)
    setMfaRequired(false)
  }

  const resetPassword = async (email: string) => {
    try {
      const appBaseUrl = (import.meta.env.VITE_APP_URL || 'https://app.platinumfinancelimited.com').replace(/\/$/, '')
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${appBaseUrl}/reset-password`,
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
    profileLoading,
    mfaRequired,
    signIn,
    signOut,
    resetPassword,
    refreshMfaState,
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
