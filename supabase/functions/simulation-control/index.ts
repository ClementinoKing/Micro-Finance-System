import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { getEffectiveBusinessDate, isValidIsoDate } from '../_shared/businessDate.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const APP_ENV = (Deno.env.get('APP_ENV') || Deno.env.get('VITE_APP_ENV') || '').toLowerCase();
const DISABLE_OUTBOUND_DURING_SIMULATION =
  (Deno.env.get('DISABLE_OUTBOUND_DURING_SIMULATION') || 'true').toLowerCase() !== 'false';

const DAILY_JOBS = [
  'daily-loan-evaluation',
  'daily-loan-reminders',
  'critical-overdue-alert',
  'daily-admin-summary',
] as const;

const WEEKLY_JOB = 'weekly-portfolio-report' as const;
const MONTHLY_JOB = 'monthly-admin-report' as const;
const OUTBOUND_JOBS = new Set<string>([
  'daily-loan-reminders',
  'critical-overdue-alert',
  'daily-admin-summary',
  'weekly-portfolio-report',
  'monthly-admin-report',
]);

type JobStatus = 'running' | 'success' | 'failed' | 'skipped';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    },
  });
}

function resolveAction(req: Request, requestBody: Record<string, unknown>): string {
  const pathname = new URL(req.url).pathname;
  const pathAction = pathname.split('/').pop() || '';
  if (
    pathAction === 'enable' ||
    pathAction === 'disable' ||
    pathAction === 'advance' ||
    pathAction === 'restart' ||
    pathAction === 'state'
  ) {
    return pathAction;
  }
  if (typeof requestBody.action === 'string') {
    return requestBody.action;
  }
  return req.method === 'GET' ? 'state' : '';
}

async function requireSuperAdminUser(req: Request, serviceClient: ReturnType<typeof createClient>) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    throw new Error('Missing authorization header');
  }

  const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser();
  if (authError || !authData.user) {
    throw new Error('Unauthorized');
  }

  const { data: requester, error: requesterError } = await serviceClient
    .from('users')
    .select('id, role, status, deleted_at')
    .eq('id', authData.user.id)
    .is('deleted_at', null)
    .single();

  if (requesterError || !requester || requester.status !== 'active') {
    throw new Error('Forbidden');
  }

  if (requester.role !== 'super_admin') {
    throw new Error('Insufficient permissions');
  }

  return authData.user;
}

function ensureStagingEnvironment() {
  if (APP_ENV !== 'staging') {
    throw new Error('Simulation controls are only available in staging environment');
  }
}

function isMonday(dateIso: string): boolean {
  const date = new Date(`${dateIso}T00:00:00Z`);
  return date.getUTCDay() === 1;
}

function isFirstDayOfMonth(dateIso: string): boolean {
  const date = new Date(`${dateIso}T00:00:00Z`);
  return date.getUTCDate() === 1;
}

async function upsertSetting(
  serviceClient: ReturnType<typeof createClient>,
  key: string,
  value: string,
  settingType: 'string' | 'number' | 'boolean' | 'json',
  description: string
) {
  const { error } = await serviceClient.from('simulation_settings').upsert({
    setting_key: key,
    setting_value: value,
    setting_type: settingType,
    category: 'simulation',
    description,
    is_public: false,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'setting_key' });

  if (error) throw error;
}

async function logJobStatus(
  serviceClient: ReturnType<typeof createClient>,
  simDate: string,
  jobName: string,
  status: JobStatus,
  details?: { error?: string; startedAt?: string; finishedAt?: string }
) {
  const payload: Record<string, unknown> = {
    sim_date: simDate,
    job_name: jobName,
    status,
    updated_at: new Date().toISOString(),
  };
  if (details?.error) payload.error = details.error;
  if (details?.startedAt) payload.started_at = details.startedAt;
  if (details?.finishedAt) payload.finished_at = details.finishedAt;

  const { error } = await serviceClient
    .from('simulation_job_runs')
    .upsert(payload, { onConflict: 'sim_date,job_name' });

  if (error) {
    throw error;
  }
}

async function hasSuccessfulRun(
  serviceClient: ReturnType<typeof createClient>,
  simDate: string,
  jobName: string
): Promise<boolean> {
  const { data, error } = await serviceClient
    .from('simulation_job_runs')
    .select('id')
    .eq('sim_date', simDate)
    .eq('job_name', jobName)
    .eq('status', 'success')
    .maybeSingle();

  if (error) return false;
  return !!data;
}

async function invokeJob(
  jobName: string,
  effectiveDate: string
): Promise<{ ok: boolean; status: number; body: unknown }> {
  if (!CRON_SECRET) {
    return { ok: false, status: 500, body: { error: 'CRON_SECRET is not configured' } };
  }

  const response = await fetch(`${SUPABASE_URL}/functions/v1/${jobName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${CRON_SECRET}`,
    },
    body: JSON.stringify({ effectiveDate }),
  });

  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return jsonResponse({ ok: true });
  }

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ error: 'Missing Supabase environment configuration' }, 500);
  }

  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    await requireSuperAdminUser(req, serviceClient);

    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const action = resolveAction(req, body as Record<string, unknown>);

    if (!action) {
      return jsonResponse({ error: 'Missing action' }, 400);
    }

    if (action === 'state') {
      const { data: state, error: stateError } = await serviceClient
        .from('simulation_state')
        .select('*')
        .single();
      if (stateError) return jsonResponse({ error: stateError.message }, 500);

      const { data: runs } = await serviceClient
        .from('simulation_job_runs')
        .select('sim_date, job_name, status, started_at, finished_at, error')
        .order('sim_date', { ascending: false })
        .order('job_name', { ascending: true })
        .limit(100);

      return jsonResponse({ state, recentRuns: runs || [] });
    }

    ensureStagingEnvironment();

    if (action === 'enable') {
      const startDateInput = typeof (body as any).startDate === 'string' ? (body as any).startDate : null;
      if (startDateInput && !isValidIsoDate(startDateInput)) {
        return jsonResponse({ error: 'Invalid startDate. Expected YYYY-MM-DD' }, 400);
      }
      const startDate = await getEffectiveBusinessDate(serviceClient, startDateInput);

      await upsertSetting(serviceClient, 'simulation.enabled', 'true', 'boolean', 'Enable business-date simulation mode');
      await upsertSetting(serviceClient, 'simulation.current_business_date', startDate, 'string', 'Current simulated business date (YYYY-MM-DD)');
      await upsertSetting(serviceClient, 'simulation.last_advanced_at', new Date().toISOString(), 'string', 'Last timestamp simulation was advanced');
      await upsertSetting(serviceClient, 'simulation.version', '1', 'number', 'Simulation config schema version');

      return jsonResponse({ success: true, enabled: true, current_business_date: startDate });
    }

    if (action === 'disable') {
      await upsertSetting(serviceClient, 'simulation.enabled', 'false', 'boolean', 'Enable business-date simulation mode');
      await upsertSetting(serviceClient, 'simulation.last_advanced_at', new Date().toISOString(), 'string', 'Last timestamp simulation was advanced');
      return jsonResponse({ success: true, enabled: false });
    }

    if (action === 'advance') {
      const days = Number((body as any).days ?? 1);
      if (!Number.isFinite(days) || days < 1 || !Number.isInteger(days)) {
        return jsonResponse({ error: 'days must be a positive integer' }, 400);
      }

      const perDayResults: Array<Record<string, unknown>> = [];

      for (let step = 0; step < days; step++) {
        const { data: advancedDate, error: advanceError } = await serviceClient.rpc('advance_business_days', { p_days: 1 });
        if (advanceError || !advancedDate) {
          return jsonResponse({ error: advanceError?.message || 'Failed to advance business date' }, 500);
        }

        const simDate = String(advancedDate);
        const jobsForDay = [
          ...DAILY_JOBS,
          ...(isMonday(simDate) ? [WEEKLY_JOB] : []),
          ...(isFirstDayOfMonth(simDate) ? [MONTHLY_JOB] : []),
        ];
        const jobResults: Array<Record<string, unknown>> = [];

        for (const jobName of jobsForDay) {
          if (DISABLE_OUTBOUND_DURING_SIMULATION && OUTBOUND_JOBS.has(jobName)) {
            await logJobStatus(serviceClient, simDate, jobName, 'skipped', {
              finishedAt: new Date().toISOString(),
              error: 'Skipped: outbound communications are disabled during simulation',
            });
            jobResults.push({
              jobName,
              status: 'skipped',
              response: { message: 'Outbound disabled during simulation' },
            });
            continue;
          }

          const skip = await hasSuccessfulRun(serviceClient, simDate, jobName);
          if (skip) {
            await logJobStatus(serviceClient, simDate, jobName, 'skipped', {
              finishedAt: new Date().toISOString(),
            });
            jobResults.push({ jobName, status: 'skipped' });
            continue;
          }

          const startedAt = new Date().toISOString();
          await logJobStatus(serviceClient, simDate, jobName, 'running', { startedAt });

          const result = await invokeJob(jobName, simDate);
          const finishedAt = new Date().toISOString();
          if (result.ok) {
            await logJobStatus(serviceClient, simDate, jobName, 'success', {
              startedAt,
              finishedAt,
            });
            jobResults.push({ jobName, status: 'success', response: result.body });
          } else {
            const errorText = typeof result.body === 'object' ? JSON.stringify(result.body) : String(result.body);
            await logJobStatus(serviceClient, simDate, jobName, 'failed', {
              startedAt,
              finishedAt,
              error: errorText.slice(0, 4000),
            });
            jobResults.push({ jobName, status: 'failed', response: result.body });
          }
        }

        perDayResults.push({ simDate, jobs: jobResults });
      }

      const { data: state } = await serviceClient.from('simulation_state').select('*').single();

      return jsonResponse({
        success: true,
        daysAdvanced: days,
        state,
        results: perDayResults,
      });
    }

    if (action === 'restart') {
      const startDateInput = typeof (body as any).startDate === 'string' ? (body as any).startDate : null;
      if (startDateInput && !isValidIsoDate(startDateInput)) {
        return jsonResponse({ error: 'Invalid startDate. Expected YYYY-MM-DD' }, 400);
      }
      const startDate = await getEffectiveBusinessDate(serviceClient, startDateInput);

      const { data: resetData, error: resetError } = await serviceClient.rpc('reset_simulation_derived_state', {
        p_restart_date: startDate,
      });
      if (resetError) {
        return jsonResponse({ error: resetError.message }, 500);
      }

      await upsertSetting(serviceClient, 'simulation.enabled', 'true', 'boolean', 'Enable business-date simulation mode');
      await upsertSetting(serviceClient, 'simulation.current_business_date', startDate, 'string', 'Current simulated business date (YYYY-MM-DD)');
      await upsertSetting(serviceClient, 'simulation.last_advanced_at', new Date().toISOString(), 'string', 'Last timestamp simulation was advanced');
      await upsertSetting(serviceClient, 'simulation.version', '1', 'number', 'Simulation config schema version');

      // Clear prior run ledger so advancing from the restarted date reruns jobs deterministically.
      const { error: clearRunsError } = await serviceClient
        .from('simulation_job_runs')
        .delete()
        .not('id', 'is', null);
      if (clearRunsError) {
        return jsonResponse({ error: clearRunsError.message }, 500);
      }

      return jsonResponse({
        success: true,
        restarted: true,
        enabled: true,
        current_business_date: startDate,
        reset: resetData || null,
      });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (error: any) {
    const message = error?.message || 'Unhandled error';
    const status = message === 'Unauthorized'
      ? 401
      : message.includes('permission') ||
        message === 'Forbidden' ||
        message === 'Insufficient permissions' ||
        message.includes('staging environment')
      ? 403
      : 500;
    console.error('simulation-control error', { message, status });
    return jsonResponse({ error: message }, status);
  }
});
