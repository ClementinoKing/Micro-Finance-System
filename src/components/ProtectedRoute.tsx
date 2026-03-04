import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { canAccessRoute } from '@/lib/rbac'
import { PageLoader } from '@/components/ui/PageLoader'

interface ProtectedRouteProps {
  children: React.ReactNode
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, userProfile, loading, profileLoading, mfaRequired } = useAuth()
  const location = useLocation()

  if (loading || (user && profileLoading)) {
    return (
      <PageLoader />
    )
  }

  if (!user) {
    return <Navigate to="/" replace />
  }

  if (mfaRequired) {
    return <Navigate to="/mfa-verify" replace />
  }

  // Check if user has access to this route based on their role
  // If profile is not loaded yet, allow access to dashboard only
  // Admin-only routes require profile to be loaded
  const adminOnlyRoutes = ['/admin', '/audit-log', '/actions']
  if (adminOnlyRoutes.includes(location.pathname)) {
    // Admin routes require profile to be loaded
    if (!userProfile) {
      return <Navigate to="/dashboard" replace />
    }
    if (!canAccessRoute(userProfile.role, location.pathname)) {
      return <Navigate to="/dashboard" replace />
    }
  } else if (userProfile && !canAccessRoute(userProfile.role, location.pathname)) {
    // For other routes, check access if profile is available
    return <Navigate to="/dashboard" replace />
  }

  return <>{children}</>
}
