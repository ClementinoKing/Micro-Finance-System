import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export type StatementLogEvent = 'view' | 'pdf_download' | 'revoked' | 'expired_attempt' | 'invalid_attempt';

export interface StatementLinkRow {
  id: string;
  loan_id: string;
  client_id: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface StatementSummary {
  principal_amount: number;
  total_interest: number;
  total_amount: number;
  total_paid: number;
  total_outstanding: number;
  accrued_penalties: number;
  total_penalties: number;
  next_payment_date: string | null;
  monthly_payment: number;
  term_months: number;
  interest_rate: number;
}

export interface StatementScheduleRow {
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

export interface StatementData {
  client_name: string;
  loan_number: string;
  summary: StatementSummary;
  schedule: StatementScheduleRow[];
}

export function createServiceClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Missing Supabase environment configuration');
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

export function baseHeaders(extra: Record<string, string> = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    ...extra,
  };
}

export function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get('x-forwarded-for');
  if (!forwarded) return null;
  return forwarded.split(',')[0]?.trim() || null;
}

export function getUserAgent(req: Request): string | null {
  return req.headers.get('user-agent');
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function generateSecureToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function logStatementAccess(
  adminClient: ReturnType<typeof createServiceClient>,
  linkId: string,
  eventType: StatementLogEvent,
  req: Request,
): Promise<void> {
  await adminClient
    .from('amortization_statement_access_logs')
    .insert({
      link_id: linkId,
      event_type: eventType,
      ip: getClientIp(req),
      user_agent: getUserAgent(req),
    });
}

export async function resolveStatementLink(
  adminClient: ReturnType<typeof createServiceClient>,
  token: string,
): Promise<
  | { ok: true; link: StatementLinkRow }
  | { ok: false; reason: 'invalid' | 'expired' | 'revoked'; link?: StatementLinkRow }
> {
  const tokenHash = await sha256Hex(token);
  const { data: link, error } = await adminClient
    .from('amortization_statement_links')
    .select('id, loan_id, client_id, token_hash, expires_at, revoked_at, created_at')
    .eq('token_hash', tokenHash)
    .single();

  if (error || !link) {
    return { ok: false, reason: 'invalid' };
  }

  if (link.revoked_at) {
    return { ok: false, reason: 'revoked', link: link as StatementLinkRow };
  }

  const now = Date.now();
  const expiry = new Date(link.expires_at).getTime();
  if (Number.isNaN(expiry) || expiry <= now) {
    return { ok: false, reason: 'expired', link: link as StatementLinkRow };
  }

  return { ok: true, link: link as StatementLinkRow };
}

export async function fetchStatementData(
  adminClient: ReturnType<typeof createServiceClient>,
  link: StatementLinkRow,
): Promise<StatementData> {
  const { data: loan, error: loanError } = await adminClient
    .from('loans')
    .select(`
      id,
      loan_number,
      principal_amount,
      total_interest,
      total_amount,
      total_paid,
      total_outstanding,
      accrued_penalties,
      next_payment_date,
      monthly_payment,
      term_months,
      interest_rate,
      client:clients(first_name, last_name)
    `)
    .eq('id', link.loan_id)
    .eq('client_id', link.client_id)
    .is('deleted_at', null)
    .single();

  if (loanError || !loan) {
    throw new Error('Statement data not found');
  }

  const { data: schedules, error: scheduleError } = await adminClient
    .from('repayment_schedules')
    .select(
      'payment_number, due_date, principal_amount, interest_amount, total_amount, paid_amount, penalty_amount, paid_date, status, balance_after_payment',
    )
    .eq('loan_id', link.loan_id)
    .order('payment_number', { ascending: true });

  if (scheduleError) {
    throw new Error(`Failed to fetch repayment schedules: ${scheduleError.message}`);
  }

  const typedSchedules = (schedules || []) as StatementScheduleRow[];
  const totalPenalties = typedSchedules.reduce(
    (sum, row) => sum + Number(row.penalty_amount || 0),
    0,
  );
  const clientFirstName = (loan.client as { first_name?: string } | null)?.first_name || '';
  const clientLastName = (loan.client as { last_name?: string } | null)?.last_name || '';

  return {
    client_name: `${clientFirstName} ${clientLastName}`.trim(),
    loan_number: loan.loan_number,
    summary: {
      principal_amount: Number(loan.principal_amount || 0),
      total_interest: Number(loan.total_interest || 0),
      total_amount: Number(loan.total_amount || 0),
      total_paid: Number(loan.total_paid || 0),
      total_outstanding: Number(loan.total_outstanding || 0),
      accrued_penalties: Number(loan.accrued_penalties || 0),
      total_penalties: totalPenalties,
      next_payment_date: loan.next_payment_date,
      monthly_payment: Number(loan.monthly_payment || 0),
      term_months: Number(loan.term_months || 0),
      interest_rate: Number(loan.interest_rate || 0),
    },
    schedule: typedSchedules,
  };
}
