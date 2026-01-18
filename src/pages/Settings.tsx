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
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import {
  Settings as SettingsIcon,
  Lock,
  Bell,
  Moon,
  Sun,
  Shield,
  Save,
  Eye,
  EyeOff,
  Mail,
  Smartphone,
  Palette,
  KeyRound,
  UserCircle,
  BadgeCheck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { toast } from '@/lib/toast';

export default function Settings() {
  const { user, userProfile } = useAuth();
  const [isDark, setIsDark] = useState(false);
  const [loading, setLoading] = useState({
    profile: false,
    password: false,
    preferences: false,
  });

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
    toast.success(`Switched to ${newIsDark ? 'dark' : 'light'} mode`);
  };

  // Handle profile update
  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(prev => ({ ...prev, profile: true }));

    try {
      if (!user) {
        throw new Error('User not authenticated');
      }

      let updateSuccess = false;
      let finalUpdateData: any = null;

      // First, try using RPC function (if it exists)
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('update_user_profile', {
          user_id: user.id,
          new_name: profileData.name,
        });

        if (!rpcError && rpcData) {
          if (Array.isArray(rpcData) && rpcData.length > 0) {
            finalUpdateData = rpcData[0];
            updateSuccess = true;
          } else if (rpcData && typeof rpcData === 'object' && !Array.isArray(rpcData)) {
            finalUpdateData = rpcData;
            updateSuccess = true;
          }
        } else if (rpcError) {
          if (rpcError.code === 'PGRST116' || rpcError.message?.includes('function') || rpcError.code === '42883' || rpcError.code === 'P0001') {
            console.warn('RPC function not available, trying direct update');
          } else {
            throw rpcError;
          }
        }
      } catch (rpcErr: any) {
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
          if (profileError.code === 'PGRST301' || profileError.message?.includes('permission') || profileError.message?.includes('policy')) {
            throw new Error(
              'Profile update failed due to security restrictions. Please contact your administrator.'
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

      // Update user metadata in Supabase Auth
      const { error: updateError } = await supabase.auth.updateUser({
        data: {
          name: profileData.name,
        },
      });

      if (updateError) {
        console.warn('Auth metadata update failed:', updateError);
      }

      if (finalUpdateData && finalUpdateData.name === profileData.name) {
        toast.success('Profile updated successfully');
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } else {
        throw new Error('Profile update may not have been saved. Please refresh and try again.');
      }
    } catch (error: any) {
      console.error('Profile update error:', error);
      toast.error(error.message || 'Failed to update profile. Please contact your administrator.');
    } finally {
      setLoading(prev => ({ ...prev, profile: false }));
    }
  };

  // Handle password change
  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(prev => ({ ...prev, password: true }));

    try {
      if (!passwordData.currentPassword || !passwordData.newPassword || !passwordData.confirmPassword) {
        throw new Error('Please fill in all password fields');
      }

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

      if (passwordData.newPassword !== passwordData.confirmPassword) {
        throw new Error('New passwords do not match');
      }

      if (passwordData.newPassword.length < 6) {
        throw new Error('Password must be at least 6 characters long');
      }

      if (passwordData.currentPassword === passwordData.newPassword) {
        throw new Error('New password must be different from current password');
      }

      const { error } = await supabase.auth.updateUser({
        password: passwordData.newPassword,
      });

      if (error) {
        throw error;
      }

      toast.success('Password updated successfully');
      setPasswordData({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
    } catch (error: any) {
      toast.error(error.message || 'Failed to update password');
    } finally {
      setLoading(prev => ({ ...prev, password: false }));
    }
  };

  // Handle preferences update
  const handlePreferencesUpdate = async () => {
    setLoading(prev => ({ ...prev, preferences: true }));

    try {
      localStorage.setItem('preferences', JSON.stringify(preferences));
      toast.success('Preferences saved successfully');
    } catch (error: any) {
      toast.error(error.message || 'Failed to save preferences');
    } finally {
      setLoading(prev => ({ ...prev, preferences: false }));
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

  const getRoleBadgeColor = (role: string | undefined): string => {
    if (!role) return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    const colors: Record<string, string> = {
      admin: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
      credit_officer: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
    };
    return colors[role] || 'bg-gray-100 text-gray-800';
  };

  const getStatusBadgeColor = (status: string | undefined): string => {
    if (!status) return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    const colors: Record<string, string> = {
      active: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      inactive: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      suspended: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    };
    return colors[status] || 'bg-gray-100 text-gray-800';
  };

  const getRoleLabel = (role: string | undefined): string => {
    if (!role) return 'Not assigned';
    const labels: Record<string, string> = {
      admin: 'Administrator',
      credit_officer: 'Credit Officer',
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
    <div className="space-y-6 md:space-y-8">
      {/* Page Header */}
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <SettingsIcon className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
            <p className="text-muted-foreground">
              Manage your account settings and preferences
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Column - Profile & Account */}
        <div className="lg:col-span-2 space-y-6">
          {/* Profile Settings */}
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <UserCircle className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle>Profile Information</CardTitle>
                  <CardDescription>
                    Update your personal information and account details
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={handleProfileUpdate} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="name" className="text-sm font-medium">
                    Full Name
                  </Label>
                  <Input
                    id="name"
                    type="text"
                    value={profileData.name}
                    onChange={(e) =>
                      setProfileData({ ...profileData, name: e.target.value })
                    }
                    placeholder="Enter your full name"
                    required
                    className="h-10"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-sm font-medium">
                    Email Address
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={profileData.email}
                    disabled
                    className="h-10 bg-muted/50"
                  />
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Mail className="h-3 w-3" />
                    Email cannot be changed. Contact your administrator to change your email.
                  </p>
                </div>
                <Separator />
                <div className="flex justify-end">
                  <Button type="submit" disabled={loading.profile} className="min-w-[120px]">
                    <Save className="h-4 w-4 mr-2" />
                    {loading.profile ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Security Settings */}
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <KeyRound className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle>Security</CardTitle>
                  <CardDescription>
                    Change your password to keep your account secure
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={handlePasswordChange} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="currentPassword" className="text-sm font-medium">
                    Current Password
                  </Label>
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
                      className="h-10 pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-10 w-10 hover:bg-transparent"
                      onClick={() =>
                        setShowPasswords({
                          ...showPasswords,
                          current: !showPasswords.current,
                        })
                      }
                    >
                      {showPasswords.current ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newPassword" className="text-sm font-medium">
                    New Password
                  </Label>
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
                      className="h-10 pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-10 w-10 hover:bg-transparent"
                      onClick={() =>
                        setShowPasswords({
                          ...showPasswords,
                          new: !showPasswords.new,
                        })
                      }
                    >
                      {showPasswords.new ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirmPassword" className="text-sm font-medium">
                    Confirm New Password
                  </Label>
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
                      className="h-10 pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-10 w-10 hover:bg-transparent"
                      onClick={() =>
                        setShowPasswords({
                          ...showPasswords,
                          confirm: !showPasswords.confirm,
                        })
                      }
                    >
                      {showPasswords.confirm ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="rounded-md bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">
                    Password must be at least 6 characters long and different from your current password.
                  </p>
                </div>
                <Separator />
                <div className="flex justify-end">
                  <Button type="submit" disabled={loading.password} className="min-w-[120px]">
                    <Lock className="h-4 w-4 mr-2" />
                    {loading.password ? 'Updating...' : 'Update Password'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Right Column - Account Info & Preferences */}
        <div className="space-y-6">
          {/* Account Information */}
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <Shield className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle>Account</CardTitle>
                  <CardDescription>
                    Your account details
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                <div>
                  <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                    Role
                  </Label>
                  <div className="mt-1.5">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
                        getRoleBadgeColor(userProfile?.role)
                      )}
                    >
                      <BadgeCheck className="h-3 w-3" />
                      {getRoleLabel(userProfile?.role)}
                    </span>
                  </div>
                </div>
                <Separator />
                <div>
                  <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                    Status
                  </Label>
                  <div className="mt-1.5">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium',
                        getStatusBadgeColor(userProfile?.status)
                      )}
                    >
                      {getStatusLabel(userProfile?.status)}
                    </span>
                  </div>
                </div>
                {userProfile?.credit_officer_loan_type && (
                  <>
                    <Separator />
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                        Loan Type
                      </Label>
                      <p className="text-sm font-medium mt-1.5 capitalize">
                        {userProfile.credit_officer_loan_type.replace('_', ' ')}
                      </p>
                    </div>
                  </>
                )}
                <Separator />
                <div>
                  <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                    User ID
                  </Label>
                  <p className="text-xs font-mono text-muted-foreground mt-1.5 break-all">
                    {user?.id || 'N/A'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Preferences */}
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <Bell className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle>Preferences</CardTitle>
                  <CardDescription>
                    Customize your experience
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Theme Preference */}
              <div className="flex items-center justify-between">
                <div className="space-y-0.5 flex-1">
                  <div className="flex items-center gap-2">
                    <Palette className="h-4 w-4 text-muted-foreground" />
                    <Label className="text-sm font-medium">Theme</Label>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {isDark ? 'Dark mode' : 'Light mode'}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleThemeToggle}
                  className="h-9 w-9"
                  title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                >
                  {isDark ? (
                    <Sun className="h-4 w-4" />
                  ) : (
                    <Moon className="h-4 w-4" />
                  )}
                </Button>
              </div>

              <Separator />

              {/* Notification Preferences */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5 flex-1">
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <Label className="text-sm font-medium">Email Notifications</Label>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Receive notifications via email
                    </p>
                  </div>
                  <Switch
                    checked={preferences.emailNotifications}
                    onCheckedChange={(checked) =>
                      setPreferences({
                        ...preferences,
                        emailNotifications: checked,
                      })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5 flex-1">
                    <div className="flex items-center gap-2">
                      <Smartphone className="h-4 w-4 text-muted-foreground" />
                      <Label className="text-sm font-medium">SMS Notifications</Label>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Receive notifications via SMS
                    </p>
                  </div>
                  <Switch
                    checked={preferences.smsNotifications}
                    onCheckedChange={(checked) =>
                      setPreferences({
                        ...preferences,
                        smsNotifications: checked,
                      })
                    }
                  />
                </div>
              </div>

              <Separator />

              <Button
                onClick={handlePreferencesUpdate}
                disabled={loading.preferences}
                variant="outline"
                className="w-full"
              >
                <Save className="h-4 w-4 mr-2" />
                {loading.preferences ? 'Saving...' : 'Save Preferences'}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
