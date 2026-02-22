import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { canAccessRoute } from '@/lib/rbac'
import { Loader } from '@/components/ui/Loader'

interface ProtectedRouteProps {
  children: React.ReactNode
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, userProfile, loading, mfaRequired } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader />
      </div>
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
