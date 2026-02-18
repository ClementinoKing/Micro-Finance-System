import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export function isValidIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function getTodayIsoDateUtc(): string {
  return new Date().toISOString().split('T')[0];
}

export async function getEffectiveBusinessDate(
  supabaseClient: ReturnType<typeof createClient>,
  providedEffectiveDate?: string | null
): Promise<string> {
  if (providedEffectiveDate && isValidIsoDate(providedEffectiveDate)) {
    return providedEffectiveDate;
  }

  try {
    const { data, error } = await supabaseClient.rpc('get_business_date');
    if (!error && data && isValidIsoDate(String(data))) {
      return String(data);
    }
  } catch {
    // fallback below
  }

  return getTodayIsoDateUtc();
}

export function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().split('T')[0];
}

