import { supabase } from './supabase';

type SimulationAction = 'state' | 'enable' | 'disable' | 'advance' | 'restart';

export interface SimulationState {
  enabled: boolean;
  current_business_date: string;
  last_advanced_at: string | null;
  version: number;
}

export interface SimulationJobRun {
  sim_date: string;
  job_name: string;
  status: 'running' | 'success' | 'failed' | 'skipped';
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

interface SimulationControlResult<T> {
  data: T | null;
  error: string | null;
}

function normalizeErrorValue(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (!value) return null;
  if (typeof value === 'object') {
    const maybeObj = value as Record<string, unknown>;
    if (typeof maybeObj.message === 'string') return maybeObj.message;
    if (typeof maybeObj.error === 'string') return maybeObj.error;
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }
  return String(value);
}

async function invokeSimulationControl<T>(
  action: SimulationAction,
  body?: Record<string, unknown>
): Promise<SimulationControlResult<T>> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey || !accessToken) {
    return { data: null, error: 'Missing Supabase configuration or auth session' };
  }

  const method = action === 'state' ? 'GET' : 'POST';
  const endpoint = `${supabaseUrl}/functions/v1/simulation-control`;

  const response = await fetch(endpoint, {
    method,
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${accessToken}`,
    },
    body: method === 'POST' ? JSON.stringify({ action, ...(body ?? {}) }) : undefined,
  });

  const responseText = await response.text();
  let payload: any = null;
  try {
    payload = responseText ? JSON.parse(responseText) : null;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    return {
      data: null,
      error:
        normalizeErrorValue(payload?.error) ||
        normalizeErrorValue(payload?.message) ||
        normalizeErrorValue(responseText) ||
        `Simulation control failed with status ${response.status}`,
    };
  }

  return { data: payload as T, error: null };
}

export function getSimulationState() {
  return invokeSimulationControl<{ state: SimulationState; recentRuns: SimulationJobRun[] }>('state');
}

export function enableSimulation(startDate: string) {
  return invokeSimulationControl<{ success: boolean; enabled: boolean; current_business_date: string }>('enable', {
    startDate,
  });
}

export function disableSimulation() {
  return invokeSimulationControl<{ success: boolean; enabled: boolean }>('disable');
}

export function advanceSimulation(days: number) {
  return invokeSimulationControl<{
    success: boolean;
    daysAdvanced: number;
    state: SimulationState;
    results: Array<{
      simDate: string;
      jobs: Array<{ jobName: string; status: string; response?: unknown }>;
    }>;
  }>('advance', {
    days,
  });
}

export function restartSimulation(startDate: string) {
  return invokeSimulationControl<{ success: boolean; enabled: boolean; current_business_date: string }>('restart', {
    startDate,
  });
}
