import { useState, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
  Palette,
  KeyRound,
  UserCircle,
  BadgeCheck,
  ShieldCheck,
  Copy,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { toast } from '@/lib/toast';
import {
  disableAllMfaFactors,
  enrollTotp,
  getMfaStatus,
  regenerateBackupCodes,
  verifyTotpEnrollment,
  type MfaFactor,
} from '@/lib/mfa';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';

export default function Settings() {
  const { user, userProfile, refreshMfaState } = useAuth();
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
  const [disableMfaPassword, setDisableMfaPassword] = useState('');

  const PREFERENCES_CACHE_KEY_PREFIX = 'settings_preferences_cache_v3:';
  const PREFERENCES_CACHE_TTL_MS = 10 * 60 * 1000;
  const MFA_CACHE_KEY_PREFIX = 'settings_mfa_cache_v1:';
  const MFA_CACHE_TTL_MS = 5 * 60 * 1000;

  // Preferences state
  const [preferences, setPreferences] = useState({
    emailNotifications: true,
    whatsappNotifications: false,
    sessionTimeoutMinutes: 30,
  });
  const sessionTimeoutOptions = [5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 480];

  const [mfaLoading, setMfaLoading] = useState(false);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaFactors, setMfaFactors] = useState<MfaFactor[]>([]);
  const [mfaSetupFactorId, setMfaSetupFactorId] = useState<string | null>(null);
  const [mfaSetupQrCode, setMfaSetupQrCode] = useState<string | null>(null);
  const [mfaSetupSecret, setMfaSetupSecret] = useState<string | null>(null);
  const [mfaTotpCode, setMfaTotpCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [hasSavedBackupCodes, setHasSavedBackupCodes] = useState(false);
  const [showBackupCodesPanel, setShowBackupCodesPanel] = useState(false);

  const hasSamePreferences = (
    a: { emailNotifications: boolean; whatsappNotifications: boolean; sessionTimeoutMinutes: number },
    b: { emailNotifications: boolean; whatsappNotifications: boolean; sessionTimeoutMinutes: number }
  ) =>
    a.emailNotifications === b.emailNotifications &&
    a.whatsappNotifications === b.whatsappNotifications &&
    a.sessionTimeoutMinutes === b.sessionTimeoutMinutes;

  const hasSameMfaFactors = (a: MfaFactor[], b: MfaFactor[]) => {
    if (a.length !== b.length) return false;
    return JSON.stringify(a) === JSON.stringify(b);
  };

  // Initialize theme state
  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    const shouldBeDark = savedTheme === 'dark';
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
  const handlePreferencesUpdate = async (nextPreferences = preferences) => {
    setLoading(prev => ({ ...prev, preferences: true }));

    try {
      if (!user) {
        throw new Error('User not authenticated');
      }

      const { error: rpcError } = await supabase.rpc('upsert_user_preferences', {
        p_email_notifications: nextPreferences.emailNotifications,
        p_whatsapp_notifications: nextPreferences.whatsappNotifications,
        p_session_timeout_minutes: nextPreferences.sessionTimeoutMinutes,
      });

      let error = rpcError;
      if (error) {
        // Fallback to direct table upsert if RPC is not yet deployed.
        const { error: tableError } = await supabase
          .from('user_preferences')
          .upsert({
            user_id: user.id,
            email_notifications: nextPreferences.emailNotifications,
            whatsapp_notifications: nextPreferences.whatsappNotifications,
            session_timeout_minutes: nextPreferences.sessionTimeoutMinutes,
          }, { onConflict: 'user_id' });
        error = tableError;
      }

      if (error) {
        // Keep a local fallback so user preferences are not lost when DB is unavailable.
        if (user) {
          localStorage.setItem(
            `${PREFERENCES_CACHE_KEY_PREFIX}${user.id}`,
            JSON.stringify({ ...nextPreferences, savedAt: Date.now() })
          );
        }
        if (error.message?.includes('relation') || error.message?.includes('user_preferences')) {
          throw new Error('Preferences table is not deployed yet. Please run the latest database migration.');
        }
        if (error.message?.includes('permission denied') || error.code === '42501') {
          throw new Error('Permission denied while saving preferences. Please apply latest database policies/migrations.');
        }
        throw error;
      }

      if (user) {
        localStorage.setItem(
          `${PREFERENCES_CACHE_KEY_PREFIX}${user.id}`,
          JSON.stringify({ ...nextPreferences, savedAt: Date.now() })
        );
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to save preferences');
    } finally {
      setLoading(prev => ({ ...prev, preferences: false }));
    }
  };

  // Load preferences from database
  useEffect(() => {
    const loadPreferences = async () => {
      if (!user) return;

      const cacheKey = `${PREFERENCES_CACHE_KEY_PREFIX}${user.id}`;

      // Warm up UI from local cache first.
      const cachedPreferences = localStorage.getItem(cacheKey);
      if (cachedPreferences) {
        try {
          const parsed = JSON.parse(cachedPreferences) as {
            emailNotifications: boolean;
            whatsappNotifications: boolean;
            sessionTimeoutMinutes?: number;
            savedAt?: number;
          };

          setPreferences({
            emailNotifications: Boolean(parsed.emailNotifications),
            whatsappNotifications: Boolean(parsed.whatsappNotifications),
            sessionTimeoutMinutes: Number(parsed.sessionTimeoutMinutes ?? 30),
          });
        } catch {
          // Ignore corrupt cache.
        }
      }

      // Skip background fetch when cache is still fresh.
      if (cachedPreferences) {
        try {
          const parsed = JSON.parse(cachedPreferences) as { savedAt?: number };
          if (parsed.savedAt && (Date.now() - parsed.savedAt) < PREFERENCES_CACHE_TTL_MS) {
            return;
          }
        } catch {
          // Ignore parse issues and continue to DB fetch.
        }
      }

      const { data, error } = await supabase
        .rpc('get_user_preferences');

      let row = data as any;
      let loadError = error;
      if (loadError) {
        // Fallback to direct table read if RPC is not yet deployed.
        const { data: tableData, error: tableError } = await supabase
          .from('user_preferences')
          .select('email_notifications, whatsapp_notifications, session_timeout_minutes')
          .eq('user_id', user.id)
          .maybeSingle();
        row = tableData as any;
        loadError = tableError;
      }

      if (loadError) {
        console.warn('Failed to load preferences', loadError);
        return;
      }

      if (row) {
        const loadedPreferences = {
          emailNotifications: Boolean(row.email_notifications),
          whatsappNotifications: Boolean(row.whatsapp_notifications),
          sessionTimeoutMinutes: Number(row.session_timeout_minutes ?? 30),
        };
        if (!hasSamePreferences(preferences, loadedPreferences)) {
          setPreferences(loadedPreferences);
        }
        localStorage.setItem(
          cacheKey,
          JSON.stringify({ ...loadedPreferences, savedAt: Date.now() })
        );
      }
    };

    loadPreferences();
  }, [user]);

  const loadMfaStatus = async (options?: { background?: boolean }) => {
    if (!user) {
      setMfaFactors([]);
      return;
    }

    const background = options?.background === true;
    const cacheKey = `${MFA_CACHE_KEY_PREFIX}${user.id}`;

    const cached = localStorage.getItem(cacheKey);
    let hasFreshCache = false;
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as { factors: MfaFactor[]; savedAt?: number };
        if (Array.isArray(parsed.factors)) {
          if (!hasSameMfaFactors(mfaFactors, parsed.factors)) {
            setMfaFactors(parsed.factors);
          }
          if (parsed.savedAt && (Date.now() - parsed.savedAt) < MFA_CACHE_TTL_MS) {
            hasFreshCache = true;
          }
        }
      } catch {
        // Ignore corrupt cache.
      }
    }

    if (!background && !hasFreshCache) {
      setMfaLoading(true);
    }

    if (hasFreshCache && background) {
      return;
    }

    try {
      const status = await getMfaStatus();
      if (!hasSameMfaFactors(mfaFactors, status.factors)) {
        setMfaFactors(status.factors);
      }
      localStorage.setItem(cacheKey, JSON.stringify({ factors: status.factors, savedAt: Date.now() }));
    } catch (error: any) {
      if (!background) {
        toast.error(error?.message || 'Failed to load two-factor authentication status');
      }
    } finally {
      setMfaLoading(false);
    }
  };

  useEffect(() => {
    void loadMfaStatus({ background: true });
  }, [user]);

  const resetMfaSetup = () => {
    setMfaSetupFactorId(null);
    setMfaSetupQrCode(null);
    setMfaSetupSecret(null);
    setMfaTotpCode('');
    setHasSavedBackupCodes(false);
  };

  const handleStartMfaSetup = async () => {
    setMfaBusy(true);
    try {
      const enrollment = await enrollTotp(`${userProfile?.name || 'User'} device`);
      setMfaSetupFactorId(enrollment.factorId);
      setMfaSetupQrCode(enrollment.qrCode);
      setMfaSetupSecret(enrollment.secret);
      setMfaTotpCode('');
      toast.success('Authenticator setup started');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to start authenticator setup');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleVerifyMfaSetup = async () => {
    if (!mfaSetupFactorId) {
      toast.error('Authenticator setup is not initialized');
      return;
    }

    if (!mfaTotpCode.trim()) {
      toast.error('Enter the 6-digit code from your authenticator app');
      return;
    }

    setMfaBusy(true);
    try {
      await verifyTotpEnrollment(mfaSetupFactorId, mfaTotpCode.trim());
      const freshCodes = await regenerateBackupCodes(10);
      setBackupCodes(freshCodes);
      setShowBackupCodesPanel(true);
      setHasSavedBackupCodes(false);
      await refreshMfaState();
      await loadMfaStatus();
      toast.success('Two-factor authentication enabled');
    } catch (error: any) {
      toast.error(error?.message || 'Verification failed');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleRegenerateBackupCodes = async () => {
    setMfaBusy(true);
    try {
      const freshCodes = await regenerateBackupCodes(10);
      setBackupCodes(freshCodes);
      setShowBackupCodesPanel(true);
      setHasSavedBackupCodes(false);
      toast.success('Backup codes regenerated');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to regenerate backup codes');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisableMfa = async () => {
    if (!disableMfaPassword.trim()) {
      toast.error('Enter your current password to disable two-factor authentication');
      return;
    }

    if (!user?.email) {
      toast.error('User email not found. Please sign out and sign in again.');
      return;
    }

    setMfaBusy(true);
    try {
      // Validate password using an isolated auth client so we do not replace
      // the current AAL2 session required for MFA unenroll operations.
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      if (!supabaseUrl || !supabaseAnonKey) {
        throw new Error('Supabase configuration missing. Check environment variables.');
      }

      const isolatedAuthClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { error: signInError } = await isolatedAuthClient.auth.signInWithPassword({
        email: user.email,
        password: disableMfaPassword,
      });

      if (signInError) {
        throw new Error('Current password is incorrect');
      }

      await disableAllMfaFactors();
      await refreshMfaState();
      await loadMfaStatus();
      setDisableMfaPassword('');
      setBackupCodes([]);
      setShowBackupCodesPanel(false);
      resetMfaSetup();
      toast.success('Two-factor authentication disabled');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to disable two-factor authentication');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleCopyBackupCodes = async () => {
    if (backupCodes.length === 0) return;

    try {
      await navigator.clipboard.writeText(backupCodes.join('\n'));
      toast.success('Backup codes copied to clipboard');
    } catch {
      toast.error('Could not copy backup codes');
    }
  };

  const getRoleBadgeColor = (role: string | undefined): string => {
    if (!role) return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    const colors: Record<string, string> = {
      admin: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
      credit_officer: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      head_of_credit: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200',
    };
    return colors[role] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  };

  const getStatusBadgeColor = (status: string | undefined): string => {
    if (!status) return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    const colors: Record<string, string> = {
      active: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      inactive: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
      suspended: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    };
    return colors[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  };

  const getRoleLabel = (role: string | undefined): string => {
    if (!role) return 'Not assigned';
    const labels: Record<string, string> = {
      admin: 'Administrator',
      credit_officer: 'Credit Officer',
      head_of_credit: 'Head of Credit',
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

  const passwordStrengthScore = [
    passwordData.newPassword.length >= 8,
    /[A-Z]/.test(passwordData.newPassword),
    /[a-z]/.test(passwordData.newPassword),
    /\d/.test(passwordData.newPassword),
    /[^A-Za-z0-9]/.test(passwordData.newPassword),
  ].filter(Boolean).length;

  const passwordStrengthLabel = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong', 'Excellent'][passwordStrengthScore];
  const passwordStrengthBarClass = [
    'w-0',
    'w-1/5 bg-red-500',
    'w-2/5 bg-orange-500',
    'w-3/5 bg-amber-500',
    'w-4/5 bg-lime-500',
    'w-full bg-emerald-500',
  ][passwordStrengthScore];
  const verifiedTotpFactors = mfaFactors.filter(
    (factor) => factor.factorType === 'totp' && factor.status === 'verified'
  );
  const mfaEnabled = verifiedTotpFactors.length > 0;
  const mfaSetupInProgress = Boolean(mfaSetupFactorId);
  const mfaQrIsDataUrl = Boolean(mfaSetupQrCode?.startsWith('data:image'));
  const mfaQrIsInlineSvg = Boolean(mfaSetupQrCode?.trim().startsWith('<svg'));

  return (
    <div className="space-y-6 md:space-y-8">
      <Card className="overflow-hidden border-slate-200 dark:border-slate-700">
        <CardContent className="relative p-0">
          <div className="absolute inset-0 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900" />
          <div className="absolute right-0 top-0 h-full w-1/2 bg-[radial-gradient(circle_at_top_right,rgba(59,130,246,0.28),transparent_55%)]" />
          <div className="relative p-6 md:p-8 text-white">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="space-y-3">
              <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium tracking-wide">
                <SettingsIcon className="h-3.5 w-3.5" />
                CONTROL CENTER
              </div>
              <div>
                <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Settings</h1>
                <p className="mt-1 max-w-xl text-sm text-slate-200 md:text-base">
                  Manage identity, security, notifications, and workspace behavior from one place.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 md:w-auto">
              <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-slate-300">Role</p>
                <p className="text-sm font-semibold">{getRoleLabel(userProfile?.role)}</p>
              </div>
              <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-slate-300">Status</p>
                <p className="text-sm font-semibold">{getStatusLabel(userProfile?.status)}</p>
              </div>
              <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-slate-300">Theme</p>
                <p className="text-sm font-semibold">{isDark ? 'Dark' : 'Light'}</p>
              </div>
            </div>
          </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="border-primary/20 shadow-sm">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-primary/10 p-2.5">
                  <UserCircle className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-xl">Profile Information</CardTitle>
                  <CardDescription>Keep your personal details up to date</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={handleProfileUpdate} className="space-y-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2 md:col-span-1">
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
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-2 md:col-span-1">
                    <Label htmlFor="email" className="text-sm font-medium">
                      Email Address
                    </Label>
                    <Input
                      id="email"
                      type="email"
                      value={profileData.email}
                      disabled
                      className="h-11 bg-muted/50"
                    />
                  </div>
                </div>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Mail className="h-3 w-3" />
                  Email cannot be changed here. Contact an administrator for email updates.
                </p>
                <Separator />
                <div className="flex justify-end">
                  <Button type="submit" disabled={loading.profile} className="min-w-[140px]">
                    <Save className="mr-2 h-4 w-4" />
                    {loading.profile ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="border-primary/20 shadow-sm">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-primary/10 p-2.5">
                  <KeyRound className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-xl">Security</CardTitle>
                  <CardDescription>Use a strong password and rotate it regularly</CardDescription>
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
                      className="h-11 pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-11 w-10 hover:bg-transparent"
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
                <div className="grid gap-4 md:grid-cols-2">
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
                        className="h-11 pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-11 w-10 hover:bg-transparent"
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
                        className="h-11 pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-11 w-10 hover:bg-transparent"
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
                </div>
                <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium">Password strength</p>
                    <p className="text-xs text-muted-foreground">{passwordData.newPassword ? passwordStrengthLabel : 'Not set'}</p>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted">
                    <div className={cn('h-1.5 rounded-full transition-all', passwordStrengthBarClass)} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Use at least 8 characters, and mix uppercase, lowercase, numbers, and symbols.
                  </p>
                </div>
                <Separator />
                <div className="flex justify-end">
                  <Button type="submit" disabled={loading.password} className="min-w-[160px]">
                    <Lock className="mr-2 h-4 w-4" />
                    {loading.password ? 'Updating...' : 'Update Password'}
                  </Button>
                </div>
              </form>

              <Separator />

              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-primary" />
                      Two-Factor Authentication
                    </h3>
                    <p className="text-xs text-muted-foreground mt-1">
                      Secure your account with an authenticator app and one-time backup codes.
                    </p>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium',
                      mfaEnabled
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-200'
                        : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {mfaLoading ? 'Checking...' : mfaEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>

                {!mfaEnabled && !mfaSetupInProgress && (
                  <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
                    <p className="text-sm text-muted-foreground">
                      2FA is currently disabled. Enabling 2FA requires a 6-digit code from your authenticator app.
                    </p>
                    <Button onClick={handleStartMfaSetup} disabled={mfaBusy || mfaLoading}>
                      {mfaBusy ? 'Starting...' : 'Enable Two-Factor Authentication'}
                    </Button>
                  </div>
                )}

                {mfaSetupInProgress && (
                  <div className="rounded-xl border border-primary/30 bg-gradient-to-br from-primary/5 via-background to-secondary/5 p-5 space-y-5">
                    <div className="space-y-1">
                      <p className="text-base font-semibold">Set up your authenticator</p>
                      <p className="text-xs text-muted-foreground">
                        Scan the QR code below or use the setup key, then enter your 6-digit verification code.
                      </p>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-lg border bg-card p-4 space-y-3">
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Step 1</p>
                        <p className="text-sm font-medium">Scan QR code</p>
                        {mfaSetupQrCode ? (
                          <div className="rounded-lg border bg-white p-3 w-fit">
                            {mfaQrIsDataUrl ? (
                              <img
                                src={mfaSetupQrCode}
                                alt="Authenticator QR code"
                                className="h-40 w-40"
                              />
                            ) : mfaQrIsInlineSvg ? (
                              <div
                                className="h-40 w-40 [&>svg]:h-full [&>svg]:w-full"
                                dangerouslySetInnerHTML={{ __html: mfaSetupQrCode }}
                              />
                            ) : (
                              <p className="text-xs text-muted-foreground">QR code unavailable</p>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">Preparing QR code...</p>
                        )}
                      </div>

                      <div className="rounded-lg border bg-card p-4 space-y-3">
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Step 2</p>
                        <p className="text-sm font-medium">Verify with 6-digit code</p>
                        <div className="rounded-md border bg-background p-3">
                          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Manual setup key</p>
                          <p className="font-mono text-xs mt-1 break-all">{mfaSetupSecret || 'Unavailable'}</p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="mfa-setup-code">Verification code</Label>
                          <Input
                            id="mfa-setup-code"
                            inputMode="numeric"
                            value={mfaTotpCode}
                            onChange={(event) => setMfaTotpCode(event.target.value.replace(/\s+/g, ''))}
                            placeholder="123456"
                            maxLength={8}
                            className="h-11"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button onClick={handleVerifyMfaSetup} disabled={mfaBusy}>
                        {mfaBusy ? 'Verifying...' : 'Verify and Enable 2FA'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={resetMfaSetup}
                        disabled={mfaBusy}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {mfaEnabled && (
                  <div className="rounded-lg border bg-muted/20 p-4 space-y-4">
                    <div className="text-xs text-muted-foreground">
                      Authenticator factors: {verifiedTotpFactors.length}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleRegenerateBackupCodes}
                        disabled={mfaBusy}
                      >
                        {mfaBusy ? 'Working...' : 'Regenerate Backup Codes'}
                      </Button>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="disable-mfa-password">Current password (required to disable)</Label>
                      <Input
                        id="disable-mfa-password"
                        type="password"
                        value={disableMfaPassword}
                        onChange={(event) => setDisableMfaPassword(event.target.value)}
                        placeholder="Enter current password"
                      />
                      <Button
                        type="button"
                        variant="destructive"
                        onClick={handleDisableMfa}
                        disabled={mfaBusy}
                      >
                        {mfaBusy ? 'Disabling...' : 'Disable Two-Factor Authentication'}
                      </Button>
                    </div>
                  </div>
                )}

                {showBackupCodesPanel && backupCodes.length > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                          Save these backup codes now
                        </p>
                        <p className="text-xs text-amber-800 dark:text-amber-200">
                          Each code works once. Regenerating codes invalidates previous ones.
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={handleCopyBackupCodes}>
                        <Copy className="h-3.5 w-3.5 mr-1" />
                        Copy
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {backupCodes.map((codeValue) => (
                        <div
                          key={codeValue}
                          className="rounded border bg-background px-2 py-1.5 font-mono text-xs"
                        >
                          {codeValue}
                        </div>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-100">
                      <input
                        type="checkbox"
                        checked={hasSavedBackupCodes}
                        onChange={(event) => setHasSavedBackupCodes(event.target.checked)}
                      />
                      I have stored these backup codes in a safe place.
                    </label>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!hasSavedBackupCodes}
                        onClick={() => {
                          setShowBackupCodesPanel(false);
                          setHasSavedBackupCodes(false);
                          resetMfaSetup();
                        }}
                      >
                        Done
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="overflow-hidden border-primary/20 shadow-sm">
            <div className="h-1.5 bg-gradient-to-r from-primary via-secondary to-primary" />
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-primary/10 p-2.5">
                  <Shield className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-xl">Account Snapshot</CardTitle>
                  <CardDescription>Your identity and access details</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border bg-background/70 p-3">
                <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">Role</Label>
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
              <div className="rounded-lg border bg-background/70 p-3">
                <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">Status</Label>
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
                <div className="rounded-lg border bg-background/70 p-3">
                  <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Loan Type
                  </Label>
                  <p className="mt-1.5 text-sm font-medium capitalize">
                    {userProfile.credit_officer_loan_type.replace('_', ' ')}
                  </p>
                </div>
              )}
              <div className="rounded-lg border bg-background/70 p-3">
                <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  User ID
                </Label>
                <p className="mt-1.5 break-all font-mono text-xs text-muted-foreground">
                  {user?.id || 'N/A'}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-primary/20 shadow-sm">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-primary/10 p-2.5">
                  <Bell className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-xl">Preferences</CardTitle>
                  <CardDescription>Choose how the platform communicates with you</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Palette className="h-4 w-4 text-muted-foreground" />
                    <Label className="text-sm font-medium">Theme</Label>
                  </div>
                  <p className="text-xs text-muted-foreground">{isDark ? 'Dark mode' : 'Light mode'}</p>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleThemeToggle}
                  className="h-9 w-9"
                  title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                >
                  {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </Button>
              </div>

              <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    <Label className="text-sm font-medium">Email Notifications</Label>
                  </div>
                  <p className="text-xs text-muted-foreground">Receive updates via email</p>
                </div>
                <Switch
                  checked={preferences.emailNotifications}
                  disabled={loading.preferences}
                  onCheckedChange={(checked) => {
                    const nextPreferences = {
                      ...preferences,
                      emailNotifications: checked,
                    };
                    setPreferences(nextPreferences);
                    void handlePreferencesUpdate(nextPreferences);
                  }}
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <WhatsAppIcon className="h-4 w-4 text-muted-foreground" />
                    <Label className="text-sm font-medium">WhatsApp Notifications</Label>
                  </div>
                  <p className="text-xs text-muted-foreground">Receive updates via WhatsApp</p>
                </div>
                <Switch
                  checked={preferences.whatsappNotifications}
                  disabled={loading.preferences}
                  onCheckedChange={(checked) => {
                    const nextPreferences = {
                      ...preferences,
                      whatsappNotifications: checked,
                    };
                    setPreferences(nextPreferences);
                    void handlePreferencesUpdate(nextPreferences);
                  }}
                />
              </div>

              <div className="rounded-lg border bg-muted/20 p-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-muted-foreground" />
                    <Label htmlFor="session-timeout" className="text-sm font-medium">Session Timeout (minutes)</Label>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Automatically sign out after inactivity.
                  </p>
                </div>
                <div className="mt-3 max-w-[180px]">
                  <Select
                    value={String(preferences.sessionTimeoutMinutes)}
                    disabled={loading.preferences}
                    onValueChange={(value) => {
                      const nextPreferences = {
                        ...preferences,
                        sessionTimeoutMinutes: Number(value),
                      };
                      setPreferences(nextPreferences);
                      void handlePreferencesUpdate(nextPreferences);
                    }}
                  >
                    <SelectTrigger id="session-timeout">
                      <SelectValue placeholder="Select timeout" />
                    </SelectTrigger>
                    <SelectContent>
                      {sessionTimeoutOptions.map((minutes) => (
                        <SelectItem key={minutes} value={String(minutes)}>
                          {minutes} minutes
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

        </div>
      </div>
    </div>
  );
}
