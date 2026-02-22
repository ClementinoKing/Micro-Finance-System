import { useState, useEffect, useRef, useCallback } from 'react';
import { Search, Bell, LogOut, Settings, Menu, X, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/hooks/useDebounce';
import { searchAll, type SearchResults } from '@/lib/search';
import { SearchResults as SearchResultsComponent } from '@/components/SearchResults';
import {
  fetchUserNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  type UserNotification,
} from '@/lib/userNotifications';
import { supabase } from '@/lib/supabase';

interface HeaderProps {
  onMobileMenuToggle?: () => void;
  isMobileMenuOpen?: boolean;
}

export function Header({ onMobileMenuToggle, isMobileMenuOpen = false }: HeaderProps) {
  const { userProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults>({
    clients: [],
    loans: [],
    applications: [],
    users: [],
    products: [],
    repayments: [],
    documents: [],
    communications: [],
    audit_logs: [],
    total: 0,
  });
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const debouncedQuery = useDebounce(searchQuery, 400);
  
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const loadNotificationsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLoadingRef = useRef(false);

  const unreadCount = notifications.filter(n => !n.read).length;

  // Fetch notifications with debouncing
  const loadNotifications = useCallback(async (force = false) => {
    if (!userProfile) return;
    
    // Prevent concurrent loads unless forced
    if (isLoadingRef.current && !force) return;
    
    isLoadingRef.current = true;
    setIsLoadingNotifications(true);
    try {
      const { data, error } = await fetchUserNotifications(userProfile);
      if (error) {
        console.error('Error loading notifications:', error);
      } else if (data) {
        setNotifications(data);
      }
    } catch (error) {
      console.error('Error loading notifications:', error);
    } finally {
      isLoadingRef.current = false;
      setIsLoadingNotifications(false);
    }
  }, [userProfile]);

  // Debounced version of loadNotifications for subscriptions
  const debouncedLoadNotifications = useCallback(() => {
    // Clear existing timeout
    if (loadNotificationsTimeoutRef.current) {
      clearTimeout(loadNotificationsTimeoutRef.current);
    }
    
    // Set new timeout (3 second debounce to reduce refresh frequency)
    loadNotificationsTimeoutRef.current = setTimeout(() => {
      loadNotifications();
    }, 3000);
  }, [loadNotifications]);

  // Initial load and set up subscriptions
  useEffect(() => {
    if (!userProfile) return;

    // Initial load
    loadNotifications(true);

    // Set up real-time subscriptions for relevant tables
    const subscriptions: any[] = [];

    // Subscribe to loan_applications changes (debounced)
    const applicationsSubscription = supabase
      .channel('loan_applications_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'loan_applications',
        },
        () => {
          debouncedLoadNotifications();
        }
      )
      .subscribe();

    subscriptions.push(applicationsSubscription);

    // Subscribe to loans changes (debounced)
    const loansSubscription = supabase
      .channel('loans_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'loans',
        },
        () => {
          debouncedLoadNotifications();
        }
      )
      .subscribe();

    subscriptions.push(loansSubscription);

    // Subscribe to repayments changes (debounced)
    const repaymentsSubscription = supabase
      .channel('repayments_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'repayments',
        },
        () => {
          debouncedLoadNotifications();
        }
      )
      .subscribe();

    subscriptions.push(repaymentsSubscription);

    // Refresh notifications every 2 minutes as fallback
    const intervalId = setInterval(() => {
      loadNotifications();
    }, 120000); // 2 minutes

    return () => {
      // Clear timeout
      if (loadNotificationsTimeoutRef.current) {
        clearTimeout(loadNotificationsTimeoutRef.current);
      }
      
      // Remove subscriptions
      subscriptions.forEach((sub) => {
        supabase.removeChannel(sub);
      });
      
      // Clear interval
      clearInterval(intervalId);
    };
  }, [userProfile]);

  // Refresh notifications when popover opens (but not if already loading)
  useEffect(() => {
    if (isNotificationsOpen && userProfile && !isLoadingRef.current) {
      loadNotifications();
    }
  }, [isNotificationsOpen, userProfile, loadNotifications]);

  // Perform search when debounced query changes
  useEffect(() => {
    const performSearch = async () => {
      if (debouncedQuery.trim().length < 2) {
        setSearchResults({
          clients: [],
          loans: [],
          applications: [],
          users: [],
          products: [],
          repayments: [],
          documents: [],
          communications: [],
          audit_logs: [],
          total: 0,
        });
        setIsSearching(false);
        setShowSearchResults(false);
        return;
      }

      setIsSearching(true);
      setShowSearchResults(true);
      
      try {
        const results = await searchAll(debouncedQuery);
        setSearchResults(results);
      } catch (error) {
        console.error('Search error:', error);
        setSearchResults({
          clients: [],
          loans: [],
          applications: [],
          users: [],
          products: [],
          repayments: [],
          documents: [],
          communications: [],
          audit_logs: [],
          total: 0,
        });
      } finally {
        setIsSearching(false);
      }
    };

    performSearch();
  }, [debouncedQuery]);

  // Close search results when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node) &&
        searchInputRef.current &&
        !searchInputRef.current.contains(event.target as Node)
      ) {
        setShowSearchResults(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Handle keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setShowSearchResults(false);
      setSearchQuery('');
      searchInputRef.current?.blur();
    } else if (e.key === 'Enter' && searchQuery.trim()) {
      // Enter key handled by form submit
      e.preventDefault();
      if (searchResults.total > 0) {
        // Navigate to first result or show all results
        const firstResult = 
          searchResults.clients[0] ||
          searchResults.loans[0] ||
          searchResults.applications[0] ||
          searchResults.users[0] ||
          searchResults.products[0] ||
          searchResults.repayments[0] ||
          searchResults.documents[0] ||
          searchResults.communications[0] ||
          searchResults.audit_logs[0];
        
        if (firstResult) {
          navigate(firstResult.url);
          setShowSearchResults(false);
          setSearchQuery('');
        }
      }
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim() && searchResults.total > 0) {
      // Navigate to first result
      const firstResult = 
        searchResults.clients[0] ||
        searchResults.loans[0] ||
        searchResults.applications[0] ||
        searchResults.users[0] ||
        searchResults.products[0] ||
        searchResults.repayments[0] ||
        searchResults.documents[0] ||
        searchResults.communications[0] ||
        searchResults.audit_logs[0];
      
      if (firstResult) {
        navigate(firstResult.url);
        setShowSearchResults(false);
        setSearchQuery('');
      }
    }
  };

  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
    if (e.target.value.trim().length >= 2) {
      setShowSearchResults(true);
    }
  };

  const handleResultClick = () => {
    setShowSearchResults(false);
    setSearchQuery('');
  };

  const handleNotificationClick = (notification: UserNotification) => {
    // Mark as read
    markNotificationAsRead(notification.id);
    setNotifications(prev =>
      prev.map(n => n.id === notification.id ? { ...n, read: true } : n)
    );
    
    // Close popover
    setIsNotificationsOpen(false);
    
    // Navigate based on notification URL
    if (notification.url) {
      navigate(notification.url);
    }
  };

  const handleMarkAllAsRead = () => {
    const notificationIds = notifications.map(n => n.id);
    markAllNotificationsAsRead(notificationIds);
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const getUserInitials = () => {
    if (!userProfile?.name) return 'U';
    const names = userProfile.name.split(' ');
    if (names.length >= 2) {
      return `${names[0][0]}${names[names.length - 1][0]}`.toUpperCase();
    }
    return userProfile.name[0].toUpperCase();
  };

  return (
    <header className="sticky top-0 z-30 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex h-16 items-center gap-4 px-4 md:px-6">
        {/* Mobile Menu Button */}
        {onMobileMenuToggle && (
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={onMobileMenuToggle}
            aria-label="Toggle menu"
          >
            {isMobileMenuOpen ? (
              <X className="h-6 w-6" />
            ) : (
              <Menu className="h-6 w-6" />
            )}
          </Button>
        )}

        {/* Right Side Actions - Search, Notifications, User Menu */}
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {/* Search Bar */}
          <div className="relative w-[42vw] min-w-[130px] sm:w-[260px] lg:w-[420px]" ref={searchContainerRef}>
            <form onSubmit={handleSearch} className="w-full">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                {isSearching && (
                  <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground animate-spin" />
                )}
                <Input
                  ref={searchInputRef}
                  type="search"
                  placeholder="Search..."
                  value={searchQuery}
                  onChange={handleSearchInputChange}
                  onKeyDown={handleKeyDown}
                  onFocus={() => {
                    if (searchQuery.trim().length >= 2) {
                      setShowSearchResults(true);
                    }
                  }}
                  className="pl-9 pr-9 w-full"
                />
              </div>
            </form>
            {/* Search Results Dropdown */}
            {showSearchResults && (
              <div className="absolute top-full left-0 mt-2 z-50">
                <SearchResultsComponent
                  results={searchResults}
                  isLoading={isSearching}
                  query={debouncedQuery}
                  onResultClick={handleResultClick}
                />
              </div>
            )}
          </div>
          {/* Notifications */}
          <Popover open={isNotificationsOpen} onOpenChange={setIsNotificationsOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="relative"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-semibold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="end">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h3 className="font-semibold">Notifications</h3>
                {unreadCount > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleMarkAllAsRead}
                    className="h-7 text-xs"
                  >
                    Mark all as read
                  </Button>
                )}
              </div>
              <div className="max-h-[400px] overflow-y-auto">
                {isLoadingNotifications ? (
                  <div className="p-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading notifications...</span>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">
                    No notifications
                  </div>
                ) : (
                  <>
                    <div className="divide-y">
                      {notifications.slice(0, 5).map((notification) => (
                        <button
                          key={notification.id}
                          onClick={() => handleNotificationClick(notification)}
                          className={cn(
                            'w-full px-4 py-3 text-left transition-colors hover:bg-muted/50',
                            !notification.read && 'bg-muted/30'
                          )}
                        >
                          <div className="flex items-start gap-3">
                            <div
                              className={cn(
                                'mt-1 h-2 w-2 rounded-full flex-shrink-0',
                                notification.type === 'info' && 'bg-blue-500',
                                notification.type === 'warning' && 'bg-yellow-500',
                                notification.type === 'success' && 'bg-green-500',
                                notification.type === 'error' && 'bg-red-500'
                              )}
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium">{notification.title}</p>
                              <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                                {notification.message}
                              </p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {notification.relativeTime}
                              </p>
                            </div>
                            {!notification.read && (
                              <div className="h-2 w-2 rounded-full bg-red-500 flex-shrink-0 mt-1" />
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                    {notifications.length > 5 && (
                      <div className="border-t px-4 py-3">
                        <Button
                          variant="ghost"
                          className="w-full justify-center text-sm"
                          onClick={() => {
                            setIsNotificationsOpen(false);
                            navigate('/notifications');
                          }}
                        >
                          See all notifications ({notifications.length})
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </PopoverContent>
          </Popover>

          {/* User Menu */}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                className="h-9 gap-2 px-2"
                aria-label="User menu"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {getUserInitials()}
                </div>
                <div className="hidden md:flex flex-col items-start">
                  <span className="text-sm font-medium">
                    {userProfile?.name || 'User'}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {userProfile?.role?.replace('_', ' ') || ''}
                  </span>
                </div>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-1" align="end">
              <div className="px-2 py-1.5 border-b">
                <p className="text-sm font-medium">{userProfile?.name || 'User'}</p>
                <p className="text-xs text-muted-foreground">{userProfile?.email || ''}</p>
              </div>
              <div className="py-1">
                <Button
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => navigate('/settings')}
                >
                  <Settings className="mr-2 h-4 w-4" />
                  Settings
                </Button>
                <Button
                  variant="ghost"
                  className="w-full justify-start text-destructive hover:text-destructive"
                  onClick={handleSignOut}
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </header>
  );
}
