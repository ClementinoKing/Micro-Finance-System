import { useState, useEffect } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Settings as SettingsIcon,
  User,
  Lock,
  Bell,
  Moon,
  Sun,
  Mail,
  Shield,
  CheckCircle,
  AlertCircle,
  Save,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

export default function Settings() {
  const { user, userProfile } = useAuth();
  const [isDark, setIsDark] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Profile form state
  const [profileData, setProfileData] = useState({
    name: '',
    email: '',
  });

  // Password form state
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false,
  });

  // Preferences state
  const [preferences, setPreferences] = useState({
    emailNotifications: true,
    smsNotifications: false,
  });

  // Initialize theme state
  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const shouldBeDark = savedTheme === 'dark' || (!savedTheme && prefersDark);
    setIsDark(shouldBeDark);
  }, []);

  // Initialize profile data
  useEffect(() => {
    if (userProfile) {
      setProfileData({
        name: userProfile.name || '',
        email: userProfile.email || user?.email || '',
      });
    }
  }, [userProfile, user]);

  // Handle theme toggle
  const handleThemeToggle = () => {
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

  // Handle profile update
  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      if (!user) {
        throw new Error('User not authenticated');
      }

      let updateSuccess = false;
      let finalUpdateData: any = null;

      // First, try using RPC function (if it exists) - this is the preferred method
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('update_user_profile', {
          user_id: user.id,
          new_name: profileData.name,
        });

        if (!rpcError && rpcData) {
          // RPC function returns an array (table), get the first result
          if (Array.isArray(rpcData) && rpcData.length > 0) {
            finalUpdateData = rpcData[0];
            updateSuccess = true;
          } else if (rpcData && typeof rpcData === 'object' && !Array.isArray(rpcData)) {
            // Sometimes it might return a single object
            finalUpdateData = rpcData;
            updateSuccess = true;
          }
        } else if (rpcError) {
          // Check if RPC function doesn't exist (404 or function not found)
          if (rpcError.code === 'PGRST116' || rpcError.message?.includes('function') || rpcError.code === '42883' || rpcError.code === 'P0001') {
            console.warn('RPC function not available, trying direct update');
            // Fall through to direct update
          } else {
            throw rpcError;
          }
        }
      } catch (rpcErr: any) {
        // If RPC fails for any reason, try direct update
        console.warn('RPC function error:', rpcErr);
      }

      // If RPC didn't work, try direct update
      if (!updateSuccess) {
        const { data: updateData, error: profileError } = await supabase
          .from('users')
          .update({ 
            name: profileData.name,
            updated_at: new Date().toISOString(),
          })
          .eq('id', user.id)
          .select()
          .single();

        if (profileError) {
          // If direct update also fails, provide helpful error message
          if (profileError.code === 'PGRST301' || profileError.message?.includes('permission') || profileError.message?.includes('policy')) {
            throw new Error(
              'Profile update failed due to security restrictions. ' +
              'Please ask your administrator to run the SQL from supabase_rpc_function.sql in the Supabase SQL Editor to enable profile updates.'
            );
          }
          throw profileError;
        }

        if (updateData) {
          finalUpdateData = updateData;
          updateSuccess = true;
        }
      }

      if (!updateSuccess || !finalUpdateData) {
        throw new Error('Profile update failed. Please try again or contact your administrator.');
      }

      // Update user metadata in Supabase Auth (for consistency)
      const { error: updateError } = await supabase.auth.updateUser({
        data: {
          name: profileData.name,
        },
      });

      // Auth metadata update failure is not critical if database update succeeded
      if (updateError) {
        console.warn('Auth metadata update failed:', updateError);
      }

      // Verify the update was successful
      if (finalUpdateData && finalUpdateData.name === profileData.name) {
        setMessage({ type: 'success', text: 'Profile updated successfully' });
        
        // Refresh the page or reload user profile after a short delay
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } else {
        throw new Error('Profile update may not have been saved. Please refresh and try again.');
      }
    } catch (error: any) {
      console.error('Profile update error:', error);
      setMessage({
        type: 'error',
        text: error.message || 'Failed to update profile. The database update may be restricted by security policies. Please contact your administrator.',
      });
    } finally {
      setLoading(false);
    }
  };

  // Handle password change
  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      // Validate all fields are filled
      if (!passwordData.currentPassword || !passwordData.newPassword || !passwordData.confirmPassword) {
        throw new Error('Please fill in all password fields');
      }

      // Verify current password by attempting to sign in
      if (!user?.email) {
        throw new Error('User email not found. Please log out and log back in.');
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: passwordData.currentPassword,
      });

      if (signInError) {
        throw new Error('Current password is incorrect');
      }

      // Validate new password
      if (passwordData.newPassword !== passwordData.confirmPassword) {
        throw new Error('New passwords do not match');
      }

      if (passwordData.newPassword.length < 6) {
        throw new Error('Password must be at least 6 characters long');
      }

      if (passwordData.currentPassword === passwordData.newPassword) {
        throw new Error('New password must be different from current password');
      }

      // Update password in Supabase Auth
      const { error } = await supabase.auth.updateUser({
        password: passwordData.newPassword,
      });

      if (error) {
        throw error;
      }

      setMessage({ type: 'success', text: 'Password updated successfully' });
      setPasswordData({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });

      // Clear message after 3 seconds
      setTimeout(() => setMessage(null), 3000);
    } catch (error: any) {
      setMessage({
        type: 'error',
        text: error.message || 'Failed to update password',
      });
    } finally {
      setLoading(false);
    }
  };

  // Handle preferences update
  const handlePreferencesUpdate = async () => {
    setLoading(true);
    setMessage(null);

    try {
      // Store preferences in localStorage (can be extended to save to backend)
      localStorage.setItem('preferences', JSON.stringify(preferences));
      
      setMessage({ type: 'success', text: 'Preferences saved successfully' });
      setTimeout(() => setMessage(null), 3000);
    } catch (error: any) {
      setMessage({
        type: 'error',
        text: error.message || 'Failed to save preferences',
      });
    } finally {
      setLoading(false);
    }
  };

  // Load preferences from localStorage
  useEffect(() => {
    const savedPreferences = localStorage.getItem('preferences');
    if (savedPreferences) {
      try {
        setPreferences(JSON.parse(savedPreferences));
      } catch (e) {
        console.warn('Failed to parse saved preferences');
      }
    }
  }, []);

  const getRoleLabel = (role: string | undefined): string => {
    if (!role) return 'Not assigned';
    const labels: Record<string, string> = {
      admin: 'Administrator',
      credit_officer: 'Credit Officer',
      agent: 'Agent',
    };
    return labels[role] || role;
  };

  const getStatusLabel = (status: string | undefined): string => {
    if (!status) return 'Unknown';
    const labels: Record<string, string> = {
      active: 'Active',
      inactive: 'Inactive',
      suspended: 'Suspended',
    };
    return labels[status] || status;
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
          <SettingsIcon className="h-8 w-8 text-primary" />
          Settings
        </h1>
        <p className="text-sm md:text-base text-muted-foreground mt-2">
          Manage your account settings and preferences
        </p>
      </div>

      {/* Message Alert */}
      {message && (
        <Card
          className={cn(
            message.type === 'success'
              ? 'border-green-500 bg-green-50 dark:bg-green-950'
              : 'border-red-500 bg-red-50 dark:bg-red-950'
          )}
        >
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              {message.type === 'success' ? (
                <CheckCircle className="h-5 w-5 text-green-600 mt-0.5" />
              ) : (
                <AlertCircle className="h-5 w-5 text-red-600 mt-0.5" />
              )}
              <p
                className={cn(
                  'text-sm',
                  message.type === 'success'
                    ? 'text-green-900 dark:text-green-100'
                    : 'text-red-900 dark:text-red-100'
                )}
              >
                {message.text}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {/* Profile Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5 text-primary" />
              Profile Settings
            </CardTitle>
            <CardDescription>
              Update your personal information
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleProfileUpdate} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Full Name</Label>
                <Input
                  id="name"
                  type="text"
                  value={profileData.name}
                  onChange={(e) =>
                    setProfileData({ ...profileData, name: e.target.value })
                  }
                  placeholder="Enter your full name"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={profileData.email}
                  disabled
                  className="bg-muted"
                />
                <p className="text-xs text-muted-foreground">
                  Email cannot be changed. Contact your administrator to change your email.
                </p>
              </div>
              <Button type="submit" disabled={loading}>
                <Save className="h-4 w-4 mr-2" />
                {loading ? 'Saving...' : 'Save Changes'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Account Information */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              Account Information
            </CardTitle>
            <CardDescription>
              Your account details (read-only)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <Label className="text-muted-foreground">Role</Label>
                <p className="text-sm font-medium mt-1">
                  {getRoleLabel(userProfile?.role)}
                </p>
              </div>
              <div>
                <Label className="text-muted-foreground">Status</Label>
                <p className="text-sm font-medium mt-1">
                  {getStatusLabel(userProfile?.status)}
                </p>
              </div>
              {userProfile?.credit_officer_loan_type && (
                <div>
                  <Label className="text-muted-foreground">Loan Type</Label>
                  <p className="text-sm font-medium mt-1 capitalize">
                    {userProfile.credit_officer_loan_type.replace('_', ' ')}
                  </p>
                </div>
              )}
              <div>
                <Label className="text-muted-foreground">User ID</Label>
                <p className="text-sm font-mono text-muted-foreground mt-1 break-all">
                  {user?.id || 'N/A'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Security Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-primary" />
              Security
            </CardTitle>
            <CardDescription>
              Change your password
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="currentPassword">Current Password</Label>
                <div className="relative">
                  <Input
                    id="currentPassword"
                    type={showPasswords.current ? 'text' : 'password'}
                    value={passwordData.currentPassword}
                    onChange={(e) =>
                      setPasswordData({
                        ...passwordData,
                        currentPassword: e.target.value,
                      })
                    }
                    placeholder="Enter your current password"
                    required
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full"
                    onClick={() =>
                      setShowPasswords({
                        ...showPasswords,
                        current: !showPasswords.current,
                      })
                    }
                  >
                    {showPasswords.current ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword">New Password</Label>
                <div className="relative">
                  <Input
                    id="newPassword"
                    type={showPasswords.new ? 'text' : 'password'}
                    value={passwordData.newPassword}
                    onChange={(e) =>
                      setPasswordData({
                        ...passwordData,
                        newPassword: e.target.value,
                      })
                    }
                    placeholder="Enter new password"
                    required
                    minLength={6}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full"
                    onClick={() =>
                      setShowPasswords({
                        ...showPasswords,
                        new: !showPasswords.new,
                      })
                    }
                  >
                    {showPasswords.new ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm New Password</Label>
                <div className="relative">
                  <Input
                    id="confirmPassword"
                    type={showPasswords.confirm ? 'text' : 'password'}
                    value={passwordData.confirmPassword}
                    onChange={(e) =>
                      setPasswordData({
                        ...passwordData,
                        confirmPassword: e.target.value,
                      })
                    }
                    placeholder="Confirm new password"
                    required
                    minLength={6}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full"
                    onClick={() =>
                      setShowPasswords({
                        ...showPasswords,
                        confirm: !showPasswords.confirm,
                      })
                    }
                  >
                    {showPasswords.confirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Password must be at least 6 characters long and different from your current password.
              </p>
              <Button type="submit" disabled={loading}>
                <Lock className="h-4 w-4 mr-2" />
                {loading ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Preferences */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-primary" />
              Preferences
            </CardTitle>
            <CardDescription>
              Customize your experience
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {/* Theme Preference */}
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Theme</Label>
                  <p className="text-sm text-muted-foreground">
                    Choose between light and dark mode
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleThemeToggle}
                  title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                >
                  {isDark ? (
                    <Sun className="h-4 w-4" />
                  ) : (
                    <Moon className="h-4 w-4" />
                  )}
                </Button>
              </div>

              {/* Notification Preferences */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Email Notifications</Label>
                    <p className="text-sm text-muted-foreground">
                      Receive notifications via email
                    </p>
                  </div>
                  <Button
                    variant={preferences.emailNotifications ? 'default' : 'outline'}
                    size="sm"
                    onClick={() =>
                      setPreferences({
                        ...preferences,
                        emailNotifications: !preferences.emailNotifications,
                      })
                    }
                  >
                    {preferences.emailNotifications ? 'On' : 'Off'}
                  </Button>
                </div>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>SMS Notifications</Label>
                    <p className="text-sm text-muted-foreground">
                      Receive notifications via SMS
                    </p>
                  </div>
                  <Button
                    variant={preferences.smsNotifications ? 'default' : 'outline'}
                    size="sm"
                    onClick={() =>
                      setPreferences({
                        ...preferences,
                        smsNotifications: !preferences.smsNotifications,
                      })
                    }
                  >
                    {preferences.smsNotifications ? 'On' : 'Off'}
                  </Button>
                </div>
              </div>

              <Button
                onClick={handlePreferencesUpdate}
                disabled={loading}
                variant="outline"
              >
                <Save className="h-4 w-4 mr-2" />
                {loading ? 'Saving...' : 'Save Preferences'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

