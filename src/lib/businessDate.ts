import { supabase } from './supabase';

let cachedBusinessDate: { value: string; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 30_000;

function getRealTodayIso(): string {
  return new Date().toISOString().split('T')[0];
}

export async function getBusinessDate(options?: { forceRefresh?: boolean }): Promise<string> {
  const forceRefresh = options?.forceRefresh === true;
  const now = Date.now();

  if (!forceRefresh && cachedBusinessDate && now - cachedBusinessDate.fetchedAt < CACHE_TTL_MS) {
    return cachedBusinessDate.value;
  }

  try {
    const { data, error } = await supabase.rpc('get_business_date');
    if (error || !data) {
      const fallback = getRealTodayIso();
      cachedBusinessDate = { value: fallback, fetchedAt: now };
      return fallback;
    }

    const value = String(data);
    cachedBusinessDate = { value, fetchedAt: now };
    return value;
  } catch {
    const fallback = getRealTodayIso();
    cachedBusinessDate = { value: fallback, fetchedAt: now };
    return fallback;
  }
}

export async function getBusinessDateObject(options?: { forceRefresh?: boolean }): Promise<Date> {
  const businessDate = await getBusinessDate(options);
  return new Date(`${businessDate}T00:00:00`);
}

export function clearBusinessDateCache(): void {
  cachedBusinessDate = null;
}

