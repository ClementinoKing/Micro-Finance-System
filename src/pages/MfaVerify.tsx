import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertTriangle, KeyRound, ShieldCheck } from 'lucide-react';
import { toast } from '@/lib/toast';
import { useAuth } from '@/contexts/AuthContext';
import { challengeTotp, getMfaStatus, recoverUsingBackupCode, verifyTotpChallenge } from '@/lib/mfa';

export default function MfaVerify() {
  const navigate = useNavigate();
  const { user, loading, mfaRequired, refreshMfaState, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [factorId, setFactorId] = useState<string | null>(null);
  const [submittingTotp, setSubmittingTotp] = useState(false);
  const [submittingBackup, setSubmittingBackup] = useState(false);
  const [mode, setMode] = useState<'totp' | 'backup'>('totp');

  useEffect(() => {
    if (!loading && !user) {
      navigate('/');
    }
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!user) return;

    const loadFactors = async () => {
      try {
        const status = await getMfaStatus();
        const verifiedTotp = status.factors.find((factor) => factor.factorType === 'totp' && factor.status === 'verified');

        if (!verifiedTotp) {
          await refreshMfaState();
          navigate('/dashboard');
          return;
        }

        setFactorId(verifiedTotp.id);
      } catch (error: any) {
        toast.error(error?.message || 'Failed to load MFA challenge');
      }
    };

    loadFactors();
  }, [user, refreshMfaState, navigate]);

  useEffect(() => {
    if (!loading && user && !mfaRequired) {
      navigate('/dashboard');
    }
  }, [loading, user, mfaRequired, navigate]);

  const isTotpDisabled = useMemo(() => !factorId || submittingTotp, [factorId, submittingTotp]);

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!factorId) {
      toast.error('Authenticator factor not found for this account');
      return;
    }

    if (!code.trim()) {
      toast.error('Enter the 6-digit code from your authenticator app');
      return;
    }

    setSubmittingTotp(true);

    try {
      const challengeId = await challengeTotp(factorId);
      await verifyTotpChallenge(factorId, challengeId, code.trim());
      await refreshMfaState();
      toast.success('Verification successful');
      navigate('/dashboard');
    } catch (error: any) {
      toast.error(error?.message || 'Invalid verification code');
    } finally {
      setSubmittingTotp(false);
    }
  };

  const handleUseBackupCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!backupCode.trim()) {
      toast.error('Enter a backup code');
      return;
    }

    setSubmittingBackup(true);
    try {
      await recoverUsingBackupCode(backupCode.trim());
      toast.success('Backup code accepted. Please sign in again.');
      await signOut();
      navigate('/');
    } catch (error: any) {
      toast.error(error?.message || 'Invalid backup code');
    } finally {
      setSubmittingBackup(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md shadow-sm">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2.5">
              <ShieldCheck className="h-5 w-5 text-primary" />
            </div>
            <div>
              <CardTitle>Verify your identity</CardTitle>
              <CardDescription>
                Two-factor authentication is enabled for this account.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid w-full grid-cols-2 gap-2">
            <Button
              type="button"
              variant={mode === 'totp' ? 'default' : 'outline'}
              onClick={() => setMode('totp')}
            >
              Authenticator
            </Button>
            <Button
              type="button"
              variant={mode === 'backup' ? 'default' : 'outline'}
              onClick={() => setMode('backup')}
            >
              Backup Code
            </Button>
          </div>
          {mode === 'totp' && (
            <div className="mt-4">
              <form onSubmit={handleVerifyTotp} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="mfa-code">6-digit code</Label>
                  <Input
                    id="mfa-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\s+/g, ''))}
                    placeholder="123456"
                    maxLength={8}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={isTotpDisabled}>
                  {submittingTotp ? 'Verifying...' : 'Verify and continue'}
                </Button>
              </form>
            </div>
          )}
          {mode === 'backup' && (
            <div className="mt-4">
              <form onSubmit={handleUseBackupCode} className="space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  <p className="flex items-start gap-2 text-xs">
                    <AlertTriangle className="h-4 w-4 mt-0.5" />
                    Backup code recovery will reset your authenticator setup. You must sign in again.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="backup-code">Backup code</Label>
                  <Input
                    id="backup-code"
                    value={backupCode}
                    onChange={(event) => setBackupCode(event.target.value.toUpperCase())}
                    placeholder="ABCD-EFGH-IJKL"
                    autoCapitalize="characters"
                    required
                  />
                </div>
                <Button type="submit" variant="outline" className="w-full" disabled={submittingBackup}>
                  <KeyRound className="mr-2 h-4 w-4" />
                  {submittingBackup ? 'Checking...' : 'Use backup code'}
                </Button>
              </form>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
