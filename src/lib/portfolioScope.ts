import { getCurrentUserNetworkAware, supabase } from './supabase';
import type { UserProfile } from '@/contexts/AuthContext';

export interface PortfolioScopeContext {
  userId: string;
  role: UserProfile['role'];
  creditOfficerLoanType: UserProfile['credit_officer_loan_type'];
  status: UserProfile['status'];
}

export async function getPortfolioScopeContext(): Promise<{
  data: PortfolioScopeContext | null;
  error: any;
}> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return { data: null, error: userError ?? { message: 'User not authenticated' } };
    }

    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('role, credit_officer_loan_type, status, deleted_at')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError || !profile || profile.deleted_at !== null) {
      return {
        data: null,
        error: profileError ?? { message: 'Unable to resolve user portfolio scope' },
      };
    }

    return {
      data: {
        userId: user.id,
        role: profile.role as UserProfile['role'],
        creditOfficerLoanType:
          (profile.credit_officer_loan_type as UserProfile['credit_officer_loan_type']) ?? null,
        status: profile.status as UserProfile['status'],
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error };
  }
}

export function isCreditOfficerPortfolioScoped(
  context: PortfolioScopeContext | null | undefined
): boolean {
  return !!context && context.role === 'credit_officer' && context.status === 'active';
}

export function applyLoanTypeFilter<T>(
  rows: T[],
  getType: (row: T) => string | null | undefined,
  loanType: string | null
): T[] {
  if (!loanType) {
    return [];
  }

  return rows.filter((row) => getType(row) === loanType);
}

export function isClientVisibleForPortfolio(
  client: { id: string; created_by_user_id?: string | null },
  matchingClientIds: Set<string>,
  userId: string
): boolean {
  if (client.created_by_user_id === userId) {
    return true;
  }

  return matchingClientIds.has(client.id);
}
