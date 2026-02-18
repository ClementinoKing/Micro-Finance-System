import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  Play,
  Power,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/contexts/AuthContext';
import {
  advanceSimulation,
  disableSimulation,
  enableSimulation,
  getSimulationState,
  restartSimulation,
  type SimulationJobRun,
  type SimulationState,
} from '@/lib/simulationControl';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

export default function SimulationClock() {
  const { userProfile } = useAuth();
  const appEnv = (import.meta.env.VITE_APP_ENV || '').toLowerCase();
  const isStaging = appEnv === 'staging';
  const isSimulationAdmin = userProfile?.role === 'admin' || userProfile?.role === 'super_admin';
  const canManageSimulation = isStaging && isSimulationAdmin;

  const [loading, setLoading] = useState(false);
  const [simulationState, setSimulationState] = useState<SimulationState | null>(null);
  const [simulationRuns, setSimulationRuns] = useState<SimulationJobRun[]>([]);
  const [simulationStartDate, setSimulationStartDate] = useState('');
  const [simulationAdvanceDays, setSimulationAdvanceDays] = useState('1');
  const [quickAdvanceMonths, setQuickAdvanceMonths] = useState('1');
  const [advanceProgress, setAdvanceProgress] = useState<{ total: number; completed: number } | null>(null);

  const statusLabel = simulationState?.enabled ? 'Enabled' : 'Disabled';

  const loadSimulationState = async () => {
    if (!canManageSimulation) return;

    setLoading(true);
    try {
      const { data, error } = await getSimulationState();
      if (error || !data) {
        throw new Error(error || 'Failed to load simulation state');
      }

      setSimulationState(data.state || null);
      setSimulationRuns(data.recentRuns || []);
      if (data.state?.current_business_date) {
        setSimulationStartDate(data.state.current_business_date);
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to load simulation state');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!canManageSimulation) return;
    loadSimulationState();
  }, [canManageSimulation]);

  const handleEnableSimulation = async () => {
    if (!simulationStartDate) {
      toast.error('Select a start date first');
      return;
    }

    setLoading(true);
    try {
      const { error } = await enableSimulation(simulationStartDate);
      if (error) {
        throw new Error(error);
      }
      toast.success('Simulation enabled');
      await loadSimulationState();
    } catch (error: any) {
      toast.error(error.message || 'Failed to enable simulation');
    } finally {
      setLoading(false);
    }
  };

  const handleDisableSimulation = async () => {
    setLoading(true);
    try {
      const { error } = await disableSimulation();
      if (error) {
        throw new Error(error);
      }
      toast.success('Simulation disabled');
      await loadSimulationState();
    } catch (error: any) {
      toast.error(error.message || 'Failed to disable simulation');
    } finally {
      setLoading(false);
    }
  };

  const handleAdvanceSimulation = async (daysOverride?: number) => {
    const parsedDays = daysOverride ?? Number(simulationAdvanceDays);
    if (!Number.isInteger(parsedDays) || parsedDays < 1) {
      toast.error('Advance days must be a positive integer');
      return;
    }

    setLoading(true);
    setAdvanceProgress({ total: parsedDays, completed: 0 });
    try {
      let lastState: SimulationState | null = simulationState;
      for (let i = 1; i <= parsedDays; i += 1) {
        const { data, error } = await advanceSimulation(1);
        if (error || !data) {
          throw new Error(error || `Failed to advance simulation on step ${i} of ${parsedDays}`);
        }
        lastState = data.state || lastState;
        setSimulationState(lastState);
        setAdvanceProgress({ total: parsedDays, completed: i });
      }

      toast.success(`Advanced ${parsedDays} business day${parsedDays > 1 ? 's' : ''}`);
      await loadSimulationState();
    } catch (error: any) {
      toast.error(error.message || 'Failed to advance simulation');
    } finally {
      setAdvanceProgress(null);
      setLoading(false);
    }
  };

  const handleRestartSimulation = async () => {
    if (!simulationStartDate) {
      toast.error('Select a start date first');
      return;
    }

    setLoading(true);
    try {
      const { error } = await restartSimulation(simulationStartDate);
      if (error) {
        throw new Error(error);
      }
      toast.success('Simulation restarted');
      await loadSimulationState();
    } catch (error: any) {
      toast.error(error.message || 'Failed to restart simulation');
    } finally {
      setLoading(false);
    }
  };

  if (!canManageSimulation) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight">Simulation Clock</h1>
          <p className="text-muted-foreground">Staging-only business-date acceleration controls</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Access Restricted</CardTitle>
            <CardDescription>
              This page is only available to admins in the staging environment.
            </CardDescription>
          </CardHeader>
          <CardContent />
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 md:space-y-8">
      <div className="rounded-2xl border bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-primary/15 p-2.5">
              <FlaskConical className="h-5 w-5 text-primary" />
            </div>
            <div className="space-y-1">
              <h1 className="text-3xl font-bold tracking-tight">Simulation Clock</h1>
              <p className="text-muted-foreground">Staging-only business-day acceleration controls</p>
            </div>
          </div>
          <Badge
            className={cn(
              'border',
              simulationState?.enabled
                ? 'border-green-300 bg-green-100 text-green-800 dark:border-green-700 dark:bg-green-900/40 dark:text-green-300'
                : 'border-red-300 bg-red-100 text-red-800 dark:border-red-700 dark:bg-red-900/40 dark:text-red-300'
            )}
          >
            {statusLabel}
          </Badge>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Current Sim Date</CardDescription>
            <CardTitle className="text-2xl">{simulationState?.current_business_date || '-'}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Recent Job Runs</CardDescription>
            <CardTitle className="text-2xl">{simulationRuns.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Environment</CardDescription>
            <CardTitle className="text-2xl uppercase">{appEnv || 'unset'}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardContent className="space-y-5 pt-6">
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
            <p className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Outbound communications can be disabled during simulation by environment configuration.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="simulation-start-date">Start Date</Label>
              <Input
                id="simulation-start-date"
                type="date"
                value={simulationStartDate}
                onChange={(e) => setSimulationStartDate(e.target.value)}
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="simulation-advance-days">Advance Business Days</Label>
              <Input
                id="simulation-advance-days"
                type="number"
                min={1}
                step={1}
                value={simulationAdvanceDays}
                onChange={(e) => setSimulationAdvanceDays(e.target.value)}
                disabled={loading}
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Button
              onClick={handleEnableSimulation}
              disabled={loading || !simulationStartDate}
              className="w-full bg-green-600 text-white hover:bg-green-700"
            >
              <Power className="mr-2 h-4 w-4" />
              Enable
            </Button>
            <Button
              onClick={handleDisableSimulation}
              disabled={loading}
              className="w-full bg-red-600 text-white hover:bg-red-700"
            >
              <Power className="mr-2 h-4 w-4" />
              Disable
            </Button>
            <Button
              variant="secondary"
              onClick={handleRestartSimulation}
              disabled={loading || !simulationStartDate}
              className="w-full"
            >
              <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} />
              Restart
            </Button>
            <Button
              onClick={() => handleAdvanceSimulation()}
              disabled={loading || !simulationState?.enabled}
              className="w-full"
            >
              <Play className="mr-2 h-4 w-4" />
              Advance
            </Button>
          </div>

          {advanceProgress ? (
            <div className="space-y-2 rounded-md border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-sm">
                <span>Simulation Progress</span>
                <span>
                  {advanceProgress.completed}/{advanceProgress.total} (
                  {Math.round((advanceProgress.completed / Math.max(advanceProgress.total, 1)) * 100)}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all duration-200"
                  style={{
                    width: `${Math.round((advanceProgress.completed / Math.max(advanceProgress.total, 1)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Select
              value={quickAdvanceMonths}
              onValueChange={(value) => {
                setQuickAdvanceMonths(value);
                const months = Number(value);
                void handleAdvanceSimulation(months * 30);
              }}
              disabled={loading || !simulationState?.enabled}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Quick advance" />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 10 }, (_, i) => {
                  const months = i + 1;
                  return (
                    <SelectItem key={months} value={String(months)}>
                      +{months} Month{months > 1 ? 's' : ''}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            <Button variant="ghost" onClick={loadSimulationState} disabled={loading}>
              <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} />
              Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Job Runs</CardTitle>
          <CardDescription>Most recent simulation worker executions and results</CardDescription>
        </CardHeader>
        <CardContent>
          {simulationRuns.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              No simulation runs yet.
            </div>
          ) : (
            <div className="max-h-[420px] overflow-auto rounded-lg border">
              <div className="divide-y">
                {simulationRuns.slice(0, 20).map((run) => (
                  <div key={`${run.sim_date}-${run.job_name}`} className="space-y-1 p-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold">{run.job_name}</p>
                      <p className="text-muted-foreground">{run.sim_date}</p>
                    </div>
                    <p className="capitalize text-muted-foreground">Status: {run.status}</p>
                    {run.error ? <p className="line-clamp-2 text-red-600">{run.error}</p> : null}
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
