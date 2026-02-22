import { supabase } from './supabase';

export interface CreateStatementLinkResponse {
  success: boolean;
  link_id: string;
  expires_at: string;
  statement_url: string;
}

export interface PublicStatementScheduleRow {
  payment_number: number;
  due_date: string;
  principal_amount: number;
  interest_amount: number;
  total_amount: number;
  paid_amount: number;
  penalty_amount: number;
  paid_date: string | null;
  status: 'pending' | 'paid' | 'overdue' | 'skipped' | 'partial';
  balance_after_payment: number;
}

export interface PublicStatementData {
  client_name: string;
  loan_number: string;
  summary: {
    principal_amount: number;
    total_interest: number;
    total_amount: number;
    total_paid: number;
    total_outstanding: number;
    accrued_penalties: number;
    total_penalties: number;
    penalties_accrued_total: number;
    penalties_paid_total: number;
    penalties_outstanding_total: number;
    overdue_penalty_count: number;
    last_penalty_accrual_date: string | null;
    next_payment_date: string | null;
    monthly_payment: number;
    term_months: number;
    interest_rate: number;
    days_overdue: number;
  };
  penalty_info: {
    penalty_rate: number;
    contractual_due_date: string | null;
    grace_period_end: string | null;
    accrual_history: Array<{
      accrual_date: string;
      outstanding_balance: number;
      penalty_amount: number;
      days_past_due: number;
    }>;
  };
  schedule: PublicStatementScheduleRow[];
}

export interface PublicStatementResponse {
  success: boolean;
  expires_at: string;
  statement: PublicStatementData;
}

function getFunctionBaseUrl(): string {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  if (!supabaseUrl) {
    throw new Error('VITE_SUPABASE_URL is not configured');
  }

  return `${supabaseUrl}/functions/v1`;
}

function getBaseHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (anonKey) {
    headers.apikey = anonKey;
  }

  return headers;
}

function normalizePublicError(payload: unknown, fallback: string): string {
  const typedPayload = payload as Record<string, unknown> | null;
  if (!typedPayload) return fallback;
  const errorValue = typedPayload.error;
  const messageValue = typedPayload.message;
  if (typeof errorValue === 'string') return errorValue;
  if (typeof messageValue === 'string') return messageValue;
  return fallback;
}

function normalizePublicErrorCode(payload: unknown): string | undefined {
  const typedPayload = payload as Record<string, unknown> | null;
  if (!typedPayload) return undefined;
  const code = typedPayload.code;
  return typeof code === 'string' ? code : undefined;
}

export function maskStatementUrlToken(statementUrl: string): string {
  try {
    const parsed = new URL(statementUrl);
    if (parsed.searchParams.has('token')) {
      parsed.searchParams.set('token', '[secure-token]');
    }
    return parsed.toString();
  } catch {
    return statementUrl.replace(/token=[^&]+/i, 'token=[secure-token]');
  }
}

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string') return error;
  return fallback;
}

export async function createAmortizationStatementLink(
  loanId: string,
  ttlDays = 7,
): Promise<{ data: CreateStatementLinkResponse | null; error: { message: string } | null }> {
  const payload = {
    loan_id: loanId,
    ttl_days: ttlDays,
  };

  const validate = (
    value: unknown,
  ): { data: CreateStatementLinkResponse | null; error: { message: string } | null } => {
    const responseData = value as Record<string, unknown> | null;
    const isValid =
      responseData &&
      typeof responseData.success === 'boolean' &&
      typeof responseData.link_id === 'string' &&
      typeof responseData.expires_at === 'string' &&
      typeof responseData.statement_url === 'string';

    if (!isValid) {
      return {
        data: null,
        error: {
          message: 'Invalid response from statement-link service',
        },
      };
    }

    return { data: responseData as unknown as CreateStatementLinkResponse, error: null };
  };

  const invokeFallback = async (
    fallbackReason?: string,
  ): Promise<{ data: CreateStatementLinkResponse | null; error: { message: string } | null }> => {
    const { data, error } = await supabase.functions.invoke('create-amortization-statement-link', {
      body: payload,
    });

    if (error) {
      const reasonPrefix = fallbackReason ? `${fallbackReason}. ` : '';
      return {
        data: null,
        error: {
          message: `${reasonPrefix}${error.message || 'Failed to create statement link'}`,
        },
      };
    }

    return validate(data);
  };

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey || !accessToken) {
      return invokeFallback();
    }

    try {
      const endpoint = `${supabaseUrl}/functions/v1/create-amortization-statement-link`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      });

      const responseText = await response.text();
      let responseData: Record<string, unknown> | null = null;
      try {
        responseData = responseText ? (JSON.parse(responseText) as Record<string, unknown>) : null;
      } catch {
        responseData = null;
      }

      if (!response.ok) {
        const message =
          (typeof responseData?.error === 'string' && responseData.error) ||
          (typeof responseData?.message === 'string' && responseData.message) ||
          responseText ||
          `Failed to create statement link (status ${response.status})`;

        return { data: null, error: { message } };
      }

      return validate(responseData);
    } catch (networkError) {
      return invokeFallback(
        `Network call to Supabase function endpoint failed (${toErrorMessage(networkError, 'fetch failed')})`,
      );
    }
  } catch (error) {
    return {
      data: null,
      error: {
        message: toErrorMessage(
          error,
          'Unable to reach statement-link service. Deploy "create-amortization-statement-link" and verify Supabase URL/network.',
        ),
      },
    };
  }
}

export async function fetchPublicAmortizationStatement(
  token: string,
): Promise<{ data: PublicStatementResponse | null; error: { message: string; code?: string } | null }> {
  try {
    const response = await fetch(
      `${getFunctionBaseUrl()}/public-amortization-statement?token=${encodeURIComponent(token)}`,
      {
        method: 'GET',
        headers: getBaseHeaders(),
      },
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const code = normalizePublicErrorCode(payload);
      return {
        data: null,
        error: {
          message: normalizePublicError(payload, 'Failed to load statement'),
          code,
        },
      };
    }

    return { data: payload as PublicStatementResponse, error: null };
  } catch (error) {
    return {
      data: null,
      error: {
        message: toErrorMessage(error, 'Failed to load statement'),
      },
    };
  }
}

export async function downloadPublicAmortizationStatementPdf(token: string): Promise<{ error: { message: string } | null }> {
  try {
    const response = await fetch(
      `${getFunctionBaseUrl()}/public-amortization-statement-pdf?token=${encodeURIComponent(token)}`,
      {
        method: 'GET',
        headers: getBaseHeaders(),
      },
    );

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      return {
        error: {
          message: normalizePublicError(payload, 'Failed to download PDF'),
        },
      };
    }

    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition') || '';
    const matchedFilename = disposition.match(/filename="?([^";]+)"?/i)?.[1];
    const fileName = matchedFilename || 'amortization-statement.pdf';

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);

    return { error: null };
  } catch (error) {
    return {
      error: {
        message: toErrorMessage(error, 'Failed to download PDF'),
      },
    };
  }
}
