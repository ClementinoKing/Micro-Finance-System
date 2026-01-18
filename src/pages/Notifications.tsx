import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, Check, CheckCheck, Filter, Bell } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchUserNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  type UserNotification,
} from '@/lib/userNotifications';
import { supabase } from '@/lib/supabase';

type NotificationFilter = 'all' | 'unread' | 'read';
type NotificationTypeFilter = 'all' | 'info' | 'warning' | 'success' | 'error';

export default function Notifications() {
  const { userProfile } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [typeFilter, setTypeFilter] = useState<NotificationTypeFilter>('all');

  const loadNotifications = async () => {
    if (!userProfile) return;
    
    setIsLoading(true);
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
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();

    // Set up real-time subscriptions
    const subscriptions: any[] = [];

    const applicationsSubscription = supabase
      .channel('notifications_applications_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'loan_applications',
        },
        () => {
          loadNotifications();
        }
      )
      .subscribe();

    subscriptions.push(applicationsSubscription);

    const loansSubscription = supabase
      .channel('notifications_loans_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'loans',
        },
        () => {
          loadNotifications();
        }
      )
      .subscribe();

    subscriptions.push(loansSubscription);

    const repaymentsSubscription = supabase
      .channel('notifications_repayments_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'repayments',
        },
        () => {
          loadNotifications();
        }
      )
      .subscribe();

    subscriptions.push(repaymentsSubscription);

    // Refresh every 30 seconds
    const intervalId = setInterval(loadNotifications, 30000);

    return () => {
      subscriptions.forEach((sub) => {
        supabase.removeChannel(sub);
      });
      clearInterval(intervalId);
    };
  }, [userProfile]);

  const handleNotificationClick = (notification: UserNotification) => {
    // Mark as read
    if (!notification.read) {
      markNotificationAsRead(notification.id);
      setNotifications(prev =>
        prev.map(n => n.id === notification.id ? { ...n, read: true } : n)
      );
    }
    
    // Navigate based on notification URL
    if (notification.url) {
      navigate(notification.url);
    }
  };

  const handleMarkAsRead = (notificationId: string) => {
    markNotificationAsRead(notificationId);
    setNotifications(prev =>
      prev.map(n => n.id === notificationId ? { ...n, read: true } : n)
    );
  };

  const handleMarkAllAsRead = () => {
    const unreadNotifications = filteredNotifications.filter(n => !n.read);
    const notificationIds = unreadNotifications.map(n => n.id);
    markAllNotificationsAsRead(notificationIds);
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  // Filter notifications
  const filteredNotifications = notifications.filter((notification) => {
    // Filter by read/unread status
    if (filter === 'unread' && notification.read) return false;
    if (filter === 'read' && !notification.read) return false;
    
    // Filter by type
    if (typeFilter !== 'all' && notification.type !== typeFilter) return false;
    
    return true;
  });

  const unreadCount = notifications.filter(n => !n.read).length;
  const filteredUnreadCount = filteredNotifications.filter(n => !n.read).length;

  const getTypeBadgeColor = (type: NotificationTypeFilter) => {
    switch (type) {
      case 'info':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
      case 'warning':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
      case 'success':
        return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
      case 'error':
        return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
      default:
        return '';
    }
  };

  const getTypeIconColor = (type: string) => {
    switch (type) {
      case 'info':
        return 'bg-blue-500';
      case 'warning':
        return 'bg-yellow-500';
      case 'success':
        return 'bg-green-500';
      case 'error':
        return 'bg-red-500';
      default:
        return 'bg-gray-500';
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Loading notifications...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Notifications</h1>
          <p className="text-muted-foreground mt-1">
            {unreadCount > 0
              ? `${unreadCount} unread notification${unreadCount !== 1 ? 's' : ''}`
              : 'All caught up!'}
          </p>
        </div>
        {filteredUnreadCount > 0 && (
          <Button onClick={handleMarkAllAsRead} variant="outline" size="sm">
            <CheckCheck className="h-4 w-4 mr-2" />
            Mark all as read
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Filter className="h-4 w-4" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {/* Read/Unread Filter */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Status:</span>
              <Button
                variant={filter === 'all' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setFilter('all')}
              >
                All ({notifications.length})
              </Button>
              <Button
                variant={filter === 'unread' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setFilter('unread')}
              >
                Unread ({unreadCount})
              </Button>
              <Button
                variant={filter === 'read' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setFilter('read')}
              >
                Read ({notifications.length - unreadCount})
              </Button>
            </div>

            {/* Type Filter */}
            <div className="flex items-center gap-2 ml-4">
              <span className="text-sm font-medium">Type:</span>
              <Button
                variant={typeFilter === 'all' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setTypeFilter('all')}
              >
                All
              </Button>
              <Button
                variant={typeFilter === 'info' ? 'default' : 'outline'}
                size="sm"
                className={typeFilter === 'info' ? getTypeBadgeColor('info') : ''}
                onClick={() => setTypeFilter('info')}
              >
                Info
              </Button>
              <Button
                variant={typeFilter === 'warning' ? 'default' : 'outline'}
                size="sm"
                className={typeFilter === 'warning' ? getTypeBadgeColor('warning') : ''}
                onClick={() => setTypeFilter('warning')}
              >
                Warning
              </Button>
              <Button
                variant={typeFilter === 'success' ? 'default' : 'outline'}
                size="sm"
                className={typeFilter === 'success' ? getTypeBadgeColor('success') : ''}
                onClick={() => setTypeFilter('success')}
              >
                Success
              </Button>
              <Button
                variant={typeFilter === 'error' ? 'default' : 'outline'}
                size="sm"
                className={typeFilter === 'error' ? getTypeBadgeColor('error') : ''}
                onClick={() => setTypeFilter('error')}
              >
                Error
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Notifications List */}
      {filteredNotifications.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Bell className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">No notifications</h3>
            <p className="text-sm text-muted-foreground text-center">
              {filter === 'unread'
                ? "You're all caught up! No unread notifications."
                : filter === 'read'
                ? 'No read notifications found.'
                : typeFilter !== 'all'
                ? `No ${typeFilter} notifications found.`
                : 'You have no notifications at this time.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredNotifications.map((notification) => (
            <Card
              key={notification.id}
              className={cn(
                'transition-all hover:shadow-md cursor-pointer',
                !notification.read && 'border-l-4 border-l-primary bg-muted/30'
              )}
              onClick={() => handleNotificationClick(notification)}
            >
              <CardContent className="p-6">
                <div className="flex items-start gap-4">
                  {/* Type Indicator */}
                  <div
                    className={cn(
                      'h-3 w-3 rounded-full flex-shrink-0 mt-1',
                      getTypeIconColor(notification.type)
                    )}
                  />

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="text-base font-semibold">{notification.title}</h3>
                          {!notification.read && (
                            <Badge variant="secondary" className="text-xs">
                              New
                            </Badge>
                          )}
                          <Badge
                            variant="outline"
                            className={cn('text-xs', getTypeBadgeColor(notification.type))}
                          >
                            {notification.type}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mb-2">
                          {notification.message}
                        </p>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          <span>{notification.relativeTime}</span>
                          {notification.entityType && (
                            <span className="capitalize">{notification.entityType}</span>
                          )}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2">
                        {!notification.read && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkAsRead(notification.id);
                            }}
                            className="h-8 w-8 p-0"
                            title="Mark as read"
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
