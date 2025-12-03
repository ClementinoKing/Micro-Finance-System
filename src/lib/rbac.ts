export type UserRole = 'admin' | 'credit_officer' | 'agent';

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

  // Admin-only routes
  const adminOnlyRoutes = ['/admin', '/audit-log'];
  if (adminOnlyRoutes.includes(route)) {
    return userRole === 'admin';
  }

  // Agent-accessible routes
  const agentRoutes = [
    '/dashboard',
    '/applications',
    '/clients',
    '/loans',
    '/repayments',
    '/documents',
    '/help',
  ];

  if (userRole === 'agent') {
    return agentRoutes.includes(route);
  }

  // Credit officer and admin can access all routes except admin-only ones
  if (userRole === 'credit_officer' || userRole === 'admin') {
    return !adminOnlyRoutes.includes(route) || userRole === 'admin';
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
      '/clients',
      '/loans',
      '/repayments',
      '/products',
      '/collections',
      '/accounting',
      '/reconciliation',
      '/reports',
      '/documents',
      '/communications',
      '/commissions',
      '/settings',
      '/admin',
      '/audit-log',
      '/help',
    ];
  }

  // Admin can access all routes
  if (userRole === 'admin') {
    return [
      '/dashboard',
      '/applications',
      '/clients',
      '/loans',
      '/repayments',
      '/products',
      '/collections',
      '/accounting',
      '/reconciliation',
      '/reports',
      '/documents',
      '/communications',
      '/commissions',
      '/settings',
      '/admin',
      '/audit-log',
      '/help',
    ];
  }

  // Credit officer can access all except admin routes
  if (userRole === 'credit_officer') {
    return [
      '/dashboard',
      '/applications',
      '/clients',
      '/loans',
      '/repayments',
      '/products',
      '/collections',
      '/accounting',
      '/reconciliation',
      '/reports',
      '/documents',
      '/communications',
      '/commissions',
      '/settings',
      '/help',
    ];
  }

  // Agent can only access limited routes
  if (userRole === 'agent') {
    return [
      '/dashboard',
      '/applications',
      '/clients',
      '/loans',
      '/repayments',
      '/documents',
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

  // Admin: All sections
  if (userRole === 'admin') {
    return {
      showKPIs: true,
      showCharts: true,
      showActivities: true,
      showAlerts: true,
    };
  }

  // Credit Officer: All sections
  if (userRole === 'credit_officer') {
    return {
      showKPIs: true,
      showCharts: true,
      showActivities: true,
      showAlerts: true,
    };
  }

  // Agent: Only KPIs
  if (userRole === 'agent') {
    return {
      showKPIs: true,
      showCharts: false,
      showActivities: false,
      showAlerts: false,
    };
  }

  return {
    showKPIs: false,
    showCharts: false,
    showActivities: false,
    showAlerts: false,
  };
}

