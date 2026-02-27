import { useEffect, useState, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { getAccessibleNavItems } from '@/lib/rbac';
import { fetchUnreviewedApplicationsCount } from '@/lib/loanApplications';
import {
  LayoutDashboard,
  FileText,
  Users,
  UsersRound,
  CreditCard,
  Receipt,
  Package,
  FolderKanban,
  BookOpen,
  BarChart3,
  Briefcase,
  Cog,
  RefreshCw,
  FileBarChart,
  File,
  MessageSquare,
  Settings,
  UserCog,
  HelpCircle,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  LogOut,
  Sun,
  Moon,
  User,
  X,
  History,
  ClipboardCheck,
  FlaskConical,
  Sparkles,
  FileUp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

interface NavItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'top' | 'portfolio' | 'operations' | 'finance' | 'admin';
}

interface NavGroup {
  id: 'portfolio' | 'operations' | 'finance' | 'admin';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, group: 'top' },
  { label: 'Actions', path: '/actions', icon: Sparkles, group: 'portfolio' },
  { label: 'Clients', path: '/clients', icon: Users, group: 'portfolio' },
  { label: 'Applications', path: '/applications', icon: FileText, group: 'portfolio' },
  { label: 'My Reviews', path: '/my-reviews', icon: ClipboardCheck, group: 'portfolio' },
  { label: 'Loans', path: '/loans', icon: CreditCard, group: 'portfolio' },
  { label: 'Import Loans', path: '/import-loans', icon: FileUp, group: 'portfolio' },
  { label: 'Repayments', path: '/repayments', icon: Receipt, group: 'portfolio' },
  { label: 'Collections', path: '/collections', icon: FolderKanban, group: 'portfolio' },
  { label: 'Products', path: '/products', icon: Package, group: 'operations' },
  { label: 'Documents', path: '/documents', icon: File, group: 'operations' },
  { label: 'Communications', path: '/communications', icon: MessageSquare, group: 'operations' },
  { label: 'Accounting', path: '/accounting', icon: BookOpen, group: 'finance' },
  { label: 'Reconciliation', path: '/reconciliation', icon: RefreshCw, group: 'finance' },
  { label: 'Reports', path: '/reports', icon: FileBarChart, group: 'finance' },
  { label: 'Audit Log', path: '/audit-log', icon: History, group: 'finance' },
  { label: 'Users', path: '/admin', icon: UsersRound, group: 'admin' },
  { label: 'Roles', path: '/roles', icon: ShieldCheck, group: 'admin' },
  { label: 'Simulation Clock', path: '/simulation-clock', icon: FlaskConical, group: 'admin' },
  { label: 'Settings', path: '/settings', icon: Settings, group: 'top' },
  { label: 'Help', path: '/help', icon: HelpCircle, group: 'top' },
];

const navGroups: NavGroup[] = [
  { id: 'portfolio', label: 'Loan Portfolio', icon: Briefcase },
  { id: 'operations', label: 'Operations', icon: Cog },
  { id: 'finance', label: 'Finance & Risk', icon: BarChart3 },
  { id: 'admin', label: 'User Management', icon: UserCog },
];

interface SidebarProps {
  isCollapsed: boolean;
  onToggle: () => void;
  onClose?: () => void;
  isMobile?: boolean;
}

export function Sidebar({ isCollapsed, onToggle, onClose, isMobile = false }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, userProfile, signOut } = useAuth();
  const [isDark, setIsDark] = useState(false);
  const [unreviewedCount, setUnreviewedCount] = useState<number>(0);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  // Filter navigation items based on user role
  const accessibleNavItems = useMemo(() => {
    const userRole = userProfile?.role;
    const accessibleRoutes = getAccessibleNavItems(userRole);
    const appEnv = (import.meta.env.VITE_APP_ENV || '').toLowerCase();
    const isStaging = appEnv === 'staging';
    const canSeeSimulationClock = isStaging && userRole === 'super_admin';

    return navItems.filter((item) => {
      if (!accessibleRoutes.includes(item.path)) return false;
      if (item.path === '/simulation-clock' && !canSeeSimulationClock) return false;
      return true;
    });
  }, [userProfile?.role]);

  const groupedNavItems = useMemo(() => {
    return navGroups
      .map((group) => ({
        ...group,
        items: accessibleNavItems.filter((item) => item.group === group.id),
      }))
      .filter((group) => group.items.length > 0);
  }, [accessibleNavItems]);

  const topNavItems = useMemo(
    () => accessibleNavItems.filter((item) => item.group === 'top'),
    [accessibleNavItems]
  );
  const primaryTopNavItems = useMemo(
    () => topNavItems.filter((item) => item.path === '/dashboard'),
    [topNavItems]
  );
  const secondaryTopNavItems = useMemo(
    () => topNavItems.filter((item) => item.path !== '/dashboard'),
    [topNavItems]
  );

  const isRouteActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);

  const activeGroupId = useMemo<Exclude<NavItem['group'], 'top'> | undefined>(() => {
    const activeItem = accessibleNavItems.find((item) => isRouteActive(item.path));
    if (!activeItem || activeItem.group === 'top') return undefined;
    return activeItem.group;
  }, [accessibleNavItems, location.pathname]);

  useEffect(() => {
    setOpenGroups((prev) => {
      const next = { ...prev };
      groupedNavItems.forEach((group, index) => {
        if (next[group.id] === undefined) {
          next[group.id] = index <= 1;
        }
      });
      return next;
    });
  }, [groupedNavItems]);

  useEffect(() => {
    if (!activeGroupId) return;
    setOpenGroups((prev) =>
      prev[activeGroupId] ? prev : { ...prev, [activeGroupId]: true }
    );
  }, [activeGroupId]);

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  useEffect(() => {
    // Always default to light mode unless an explicit saved preference exists.
    const savedTheme = localStorage.getItem('theme');
    const shouldBeDark = savedTheme === 'dark';
    
    setIsDark(shouldBeDark);
    if (shouldBeDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
      if (!savedTheme) {
        localStorage.setItem('theme', 'light');
      }
    }
  }, []);

  // Fetch unreviewed applications count
  useEffect(() => {
    const loadUnreviewedCount = async () => {
      if (!userProfile) return;
      
      // Only fetch count for users who have access to My Reviews
      const accessibleRoutes = getAccessibleNavItems(userProfile.role);
      if (!accessibleRoutes.includes('/my-reviews')) return;

      const { data, error } = await fetchUnreviewedApplicationsCount();
      if (!error && data !== null) {
        setUnreviewedCount(data);
      }
    };

    loadUnreviewedCount();
    
    // Refresh count every 30 seconds
    const interval = setInterval(loadUnreviewedCount, 30000);
    
    return () => clearInterval(interval);
  }, [userProfile]);

  const toggleTheme = () => {
    const newIsDark = !isDark;
    setIsDark(newIsDark);
    
    if (newIsDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/');
  };

  const groupsToRender = (isCollapsed && !isMobile)
    ? [{ id: 'collapsed', label: 'Navigation', icon: LayoutDashboard, items: groupedNavItems.flatMap((g) => g.items) }]
    : groupedNavItems;
  const shouldShowText = !isCollapsed || isMobile;
  const roleLabel = userProfile?.role ? userProfile.role.replace('_', ' ') : 'user';

  return (
    <div
      className={cn(
        'flex h-[100dvh] md:h-screen flex-col border-r border-primary-foreground/20 bg-primary text-primary-foreground dark:border-white/10 dark:bg-[#0b111b] transition-all duration-300',
        isCollapsed && !isMobile ? 'w-16' : 'w-64',
        isMobile && 'w-72'
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-primary-foreground/20 p-3">
        <div className={cn('flex items-center gap-3 min-w-0', !shouldShowText && 'w-full justify-center')}>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl">
            <img
              src="/svg/Platinum_favicon.svg"
              alt="Platinum Finance LTD"
              className="h-9 w-9 rounded-xl"
            />
          </div>
          {shouldShowText && (
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-wide">Platinum Finance LTD</h1>
              <p className="truncate text-[11px] uppercase text-primary-foreground/65">{roleLabel}</p>
            </div>
          )}
        </div>
        {!isMobile && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggle}
            className="ml-auto text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground"
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? (
              <ChevronRight className="h-5 w-5" />
            ) : (
              <ChevronLeft className="h-5 w-5" />
            )}
          </Button>
        )}
        {isMobile && onClose && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="ml-auto text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </Button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        <ul className="space-y-2">
          {shouldShowText && primaryTopNavItems.length > 0 && (
            <li className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-primary-foreground/55">
              Main
            </li>
          )}
          {primaryTopNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = isRouteActive(item.path);
            return (
              <li key={item.path}>
                <Link
                  to={item.path}
                  onClick={onClose}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    'hover:bg-primary-foreground/10 hover:text-primary-foreground',
                    isActive
                      ? 'bg-primary-foreground/20 text-primary-foreground shadow-sm'
                      : 'text-primary-foreground/70',
                    isCollapsed && !isMobile && 'justify-center'
                  )}
                  title={isCollapsed && !isMobile ? item.label : undefined}
                >
                  {isActive && <span className="absolute left-0 top-1/2 h-7 w-1.5 -translate-y-1/2 rounded-r bg-secondary" />}
                  <Icon className="h-5 w-5 shrink-0" />
                  {shouldShowText && <span className="flex-1 truncate">{item.label}</span>}
                </Link>
              </li>
            );
          })}
          {shouldShowText && groupsToRender.length > 0 && (
            <li className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-primary-foreground/55">
              Workspace
            </li>
          )}
          {groupsToRender.map((group) => (
            <li key={group.id}>
              {shouldShowText && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    'hover:bg-primary-foreground/10 hover:text-primary-foreground',
                    activeGroupId === group.id
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : 'text-primary-foreground/80'
                  )}
                >
                  <group.icon className="h-5 w-5 shrink-0" />
                  <span className="flex-1 text-left">{group.label}</span>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 transition-transform',
                      openGroups[group.id] ? 'rotate-0' : '-rotate-90'
                    )}
                  />
                </button>
              )}
              {(isCollapsed && !isMobile ? true : openGroups[group.id]) && (
                <ul className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = isRouteActive(item.path);
                    const showBadge = item.path === '/my-reviews' && unreviewedCount > 0;

                    return (
                      <li key={item.path}>
                        <Link
                          to={item.path}
                          onClick={onClose}
                          aria-current={isActive ? 'page' : undefined}
                          className={cn(
                            'relative flex items-center gap-3 rounded-lg py-2 text-sm font-medium transition-colors',
                            isCollapsed && !isMobile ? 'px-3' : 'pl-8 pr-3',
                            'hover:bg-primary-foreground/10 hover:text-primary-foreground',
                            isActive
                              ? 'bg-primary-foreground/20 text-primary-foreground shadow-sm'
                              : 'text-primary-foreground/70',
                            isCollapsed && !isMobile && 'justify-center'
                          )}
                          title={isCollapsed && !isMobile ? item.label : undefined}
                        >
                          {isActive && <span className="absolute left-0 top-1/2 h-7 w-1 -translate-y-1/2 rounded-r bg-secondary" />}
                          <div className="relative">
                            <Icon className="h-5 w-5 shrink-0" />
                            {showBadge && (isCollapsed && !isMobile) && (
                              <span className="absolute -top-1 -right-1 flex items-center justify-center h-4 w-4 rounded-full text-[10px] font-bold bg-red-500 text-white">
                                {unreviewedCount > 99 ? '99+' : unreviewedCount}
                              </span>
                            )}
                          </div>
                          {shouldShowText && (
                            <span className="flex items-center gap-2 flex-1">
                              {item.label}
                              {showBadge && (
                                <span className="flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-full bg-red-500 text-white text-xs font-bold">
                                  {unreviewedCount > 99 ? '99+' : unreviewedCount}
                                </span>
                              )}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          ))}
          {secondaryTopNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = isRouteActive(item.path);
            return (
              <li key={item.path}>
                <Link
                  to={item.path}
                  onClick={onClose}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    'hover:bg-primary-foreground/10 hover:text-primary-foreground',
                    isActive
                      ? 'bg-primary-foreground/20 text-primary-foreground shadow-sm'
                      : 'text-primary-foreground/70',
                    isCollapsed && !isMobile && 'justify-center'
                  )}
                  title={isCollapsed && !isMobile ? item.label : undefined}
                >
                  {isActive && <span className="absolute left-0 top-1/2 h-7 w-1.5 -translate-y-1/2 rounded-r bg-secondary" />}
                  <Icon className="h-5 w-5 shrink-0" />
                  {shouldShowText && <span className="flex-1 truncate">{item.label}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* User Info */}
      <div className="p-2">
        <div className={cn(
          'flex items-center gap-3 rounded-lg border border-primary-foreground/20 bg-primary-foreground/5 p-3',
          isCollapsed && !isMobile && 'justify-center'
        )}>
          <div className="flex-shrink-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-foreground/20">
              <User className="h-5 w-5 text-primary-foreground" />
            </div>
          </div>
          {shouldShowText && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-primary-foreground truncate">
                {userProfile?.name || user?.email?.split('@')[0] || 'User'}
              </p>
              <p className="truncate text-xs text-primary-foreground/70">
                {userProfile?.email || user?.email || 'No email'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Footer with Logout and Theme Switcher */}
      <div className="border-t border-primary-foreground/20 p-2">
        <div className={cn('flex gap-1', (isCollapsed && !isMobile) ? 'flex-col' : 'flex-row')}>
          <Button
            variant="ghost"
            onClick={handleLogout}
            size={(isCollapsed && !isMobile) ? 'icon' : 'default'}
            className={cn(
              'text-primary-foreground/75 hover:bg-primary-foreground/10 hover:text-primary-foreground',
              (isCollapsed && !isMobile) ? 'w-full' : 'flex-[3] justify-start gap-3'
            )}
            title={(isCollapsed && !isMobile) ? 'Logout' : undefined}
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {shouldShowText && <span className="text-sm font-medium">Logout</span>}
          </Button>
          <Button
            variant="ghost"
            onClick={toggleTheme}
            size="icon"
            className={cn(
              'text-primary-foreground/75 hover:bg-primary-foreground/10 hover:text-primary-foreground',
              (isCollapsed && !isMobile) ? 'w-full' : 'flex-1'
            )}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? (
              <Sun className="h-5 w-5 shrink-0" />
            ) : (
              <Moon className="h-5 w-5 shrink-0" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
