export type UserRole = 'super_admin' | 'admin' | 'credit_officer' | 'head_of_credit';

/**
 * Check if user has a specific role
 */
export function hasRole(userRole: UserRole | null | undefined, requiredRole: UserRole): boolean {
  if (!userRole) return false;
  return userRole === requiredRole;
}

/**
 * Check if user has any of the specified roles
 */
export function hasAnyRole(userRole: UserRole | null | undefined, roles: UserRole[]): boolean {
  if (!userRole) return false;
  return roles.includes(userRole);
}

/**
 * Check if user can access a specific route
 */
export function canAccessRoute(userRole: UserRole | null | undefined, route: string): boolean {
  if (!userRole) return false;

  if (route === '/simulation-clock') {
    return userRole === 'super_admin';
  }

  // Admin-only routes
  const adminOnlyRoutes = ['/admin', '/roles', '/audit-log', '/actions'];
  if (adminOnlyRoutes.includes(route)) {
    return userRole === 'admin' || userRole === 'super_admin';
  }

  // Credit officer and admin can access all routes except admin-only ones
  if (userRole === 'credit_officer' || userRole === 'head_of_credit' || userRole === 'admin' || userRole === 'super_admin') {
    return !adminOnlyRoutes.includes(route) || userRole === 'admin' || userRole === 'super_admin';
  }

  return false;
}

/**
 * Get navigation items accessible to a role
 * If role is not available, returns a default set to keep app functional
 */
export function getAccessibleNavItems(userRole: UserRole | null | undefined): string[] {
  // If profile not loaded, show default navigation (admin-level access)
  // This allows the app to remain functional while profile loads
  // Once profile loads, proper role-based filtering will apply
  if (!userRole) {
    return [
      '/dashboard',
      '/applications',
      '/my-reviews',
      '/clients',
      '/loans',
      '/import-loans',
      '/repayments',
      '/products',
      '/actions',
      '/collections',
      '/accounting',
      '/reconciliation',
      '/reports',
      '/documents',
      '/communications',
      '/settings',
      '/admin',
      '/roles',
      '/audit-log',
      '/help',
    ];
  }

  // Admin can access all routes
  if (userRole === 'admin' || userRole === 'super_admin') {
    const items = [
      '/dashboard',
      '/applications',
      '/my-reviews',
      '/clients',
      '/loans',
      '/import-loans',
      '/repayments',
      '/products',
      '/actions',
      '/collections',
      '/accounting',
      '/reconciliation',
      '/reports',
      '/documents',
      '/communications',
      '/settings',
      '/admin',
      '/roles',
      '/audit-log',
      '/help',
    ];

    if (userRole === 'super_admin') {
      items.push('/simulation-clock');
    }

    return items;
  }

  // Credit officer can access all except admin routes
  if (userRole === 'credit_officer' || userRole === 'head_of_credit') {
    return [
      '/dashboard',
      '/applications',
      '/my-reviews',
      '/clients',
      '/loans',
      '/import-loans',
      '/repayments',
      '/products',
      '/collections',
      '/accounting',
      '/reconciliation',
      '/reports',
      '/documents',
      '/communications',
      '/settings',
      '/help',
    ];
  }

  return [];
}

/**
 * Get dashboard sections accessible to a role
 */
export interface DashboardSections {
  showKPIs: boolean;
  showCharts: boolean;
  showActivities: boolean;
  showAlerts: boolean;
}

export function getAccessibleDashboardSections(
  userRole: UserRole | null | undefined
): DashboardSections {
  // If profile not loaded, show all sections by default
  // This allows the app to remain functional while profile loads
  // Once profile loads, proper role-based filtering will apply
  if (!userRole) {
    return {
      showKPIs: true,
      showCharts: true,
      showActivities: true,
      showAlerts: true,
    };
  }

  // Admin and super admin: All sections
  if (userRole === 'admin' || userRole === 'super_admin') {
    return {
      showKPIs: true,
      showCharts: true,
      showActivities: true,
      showAlerts: true,
    };
  }

  // Credit Officer: All sections
  if (userRole === 'credit_officer' || userRole === 'head_of_credit') {
    return {
      showKPIs: true,
      showCharts: true,
      showActivities: true,
      showAlerts: true,
    };
  }

  return {
    showKPIs: false,
    showCharts: false,
    showActivities: false,
    showAlerts: false,
  };
}
