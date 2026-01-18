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
  CreditCard,
  Receipt,
  Package,
  FolderKanban,
  BookOpen,
  RefreshCw,
  FileBarChart,
  File,
  MessageSquare,
  Settings,
  UserCog,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Sun,
  Moon,
  User,
  X,
  History,
  ClipboardCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

interface NavItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { label: 'Clients', path: '/clients', icon: Users },
  { label: 'Applications', path: '/applications', icon: FileText },
  { label: 'My Reviews', path: '/my-reviews', icon: ClipboardCheck },
  { label: 'Loans', path: '/loans', icon: CreditCard },
  { label: 'Repayments', path: '/repayments', icon: Receipt },
  { label: 'Products', path: '/products', icon: Package },
  { label: 'Collections', path: '/collections', icon: FolderKanban },
  { label: 'Accounting', path: '/accounting', icon: BookOpen },
  { label: 'Reconciliation', path: '/reconciliation', icon: RefreshCw },
  { label: 'Reports', path: '/reports', icon: FileBarChart },
  { label: 'Documents', path: '/documents', icon: File },
  { label: 'Communications', path: '/communications', icon: MessageSquare },
  { label: 'Settings', path: '/settings', icon: Settings },
  { label: 'Users', path: '/admin', icon: UserCog },
  { label: 'Audit Log', path: '/audit-log', icon: History },
  { label: 'Help', path: '/help', icon: HelpCircle },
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

  // Filter navigation items based on user role
  const accessibleNavItems = useMemo(() => {
    const userRole = userProfile?.role;
    const accessibleRoutes = getAccessibleNavItems(userRole);
    return navItems.filter((item) => accessibleRoutes.includes(item.path));
  }, [userProfile?.role]);

  useEffect(() => {
    // Check for saved theme preference or default to light mode
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const shouldBeDark = savedTheme === 'dark' || (!savedTheme && prefersDark);
    
    setIsDark(shouldBeDark);
    if (shouldBeDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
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

  return (
    <div
      className={cn(
        'flex flex-col h-screen bg-primary border-r border-primary-foreground/20 transition-all duration-300',
        isCollapsed && !isMobile ? 'w-16' : 'w-64',
        isMobile && 'w-64'
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-primary-foreground/20">
        {(!isCollapsed || isMobile) && (
          <h1 className="text-xl font-bold text-primary-foreground">Platinum Finance</h1>
        )}
        {!isMobile && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggle}
            className="ml-auto hover:bg-primary-foreground/10 text-primary-foreground"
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
            className="ml-auto hover:bg-primary-foreground/10 text-primary-foreground"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </Button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-2">
        <ul className="space-y-1">
          {accessibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            const showBadge = item.path === '/my-reviews' && unreviewedCount > 0;

            return (
              <li key={item.path}>
                <Link
                  to={item.path}
                  onClick={onClose}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors',
                    'hover:bg-primary-foreground/10 hover:text-primary-foreground',
                    isActive
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : 'text-primary-foreground/70',
                    isCollapsed && !isMobile && 'justify-center'
                  )}
                  title={isCollapsed && !isMobile ? item.label : undefined}
                >
                  <div className="relative">
                    <Icon className="h-5 w-5 shrink-0" />
                    {showBadge && (isCollapsed && !isMobile) && (
                      <span className="absolute -top-1 -right-1 flex items-center justify-center h-4 w-4 rounded-full text-[10px] font-bold bg-red-500 text-white">
                        {unreviewedCount > 99 ? '99+' : unreviewedCount}
                      </span>
                    )}
                  </div>
                  {(!isCollapsed || isMobile) && (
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
      </nav>

      {/* User Info */}
      <div className="p-2">
        <div className={cn(
          'flex items-center gap-3 border border-primary-foreground/20 rounded-md p-3',
          isCollapsed && !isMobile && 'justify-center'
        )}>
          <div className="flex-shrink-0">
            <div className="h-10 w-10 rounded-full bg-primary-foreground/20 flex items-center justify-center">
              <User className="h-5 w-5 text-primary-foreground" />
            </div>
          </div>
          {(!isCollapsed || isMobile) && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-primary-foreground truncate">
                {user?.email?.split('@')[0] || 'User'}
              </p>
              <p className="text-xs text-primary-foreground/70 truncate">
                {user?.email || 'No email'}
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
              'hover:bg-primary-foreground/10 hover:text-primary-foreground text-primary-foreground/70',
              (isCollapsed && !isMobile) ? 'w-full' : 'flex-[3] justify-start gap-3'
            )}
            title={(isCollapsed && !isMobile) ? 'Logout' : undefined}
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {(!isCollapsed || isMobile) && <span className="text-sm font-medium">Logout</span>}
          </Button>
          <Button
            variant="ghost"
            onClick={toggleTheme}
            size="icon"
            className={cn(
              'hover:bg-primary-foreground/10 hover:text-primary-foreground text-primary-foreground/70',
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

