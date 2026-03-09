import type { LoanApplication } from '@/lib/loanApplications';
import type { Loan } from '@/lib/loans';

const GROUP_NAME_FALLBACK = 'Unnamed Group';
const INDIVIDUAL_FALLBACK = 'N/A';

function normalizeText(value: string | null | undefined): string {
  return String(value || '').trim();
}

function getClientFullName(
  client: { first_name?: string | null; last_name?: string | null } | null | undefined
): string {
  const firstName = normalizeText(client?.first_name);
  const lastName = normalizeText(client?.last_name);
  return `${firstName} ${lastName}`.trim();
}

export function getApplicationDisplayName(
  application:
    | (Partial<LoanApplication> & {
        client?: { first_name?: string | null; last_name?: string | null } | null;
        product?: { requires_group?: boolean | null } | null;
      })
    | null
    | undefined
): string {
  if (!application) return INDIVIDUAL_FALLBACK;

  const groupName = normalizeText(application.group_name);
  if (groupName) return groupName;

  const isGroup = application.product?.requires_group === true;
  if (isGroup) return GROUP_NAME_FALLBACK;

  return getClientFullName(application.client) || INDIVIDUAL_FALLBACK;
}

export function getLoanDisplayName(
  loan:
    | (Partial<Loan> & {
        client?: { first_name?: string | null; last_name?: string | null } | null;
        application?: { group_name?: string | null } | null;
        product?: { requires_group?: boolean | null } | null;
      })
    | null
    | undefined
): string {
  if (!loan) return INDIVIDUAL_FALLBACK;

  const groupName = normalizeText(loan.application?.group_name);
  if (groupName) return groupName;

  const isGroup = loan.product?.requires_group === true;
  if (isGroup) return GROUP_NAME_FALLBACK;

  return getClientFullName(loan.client) || INDIVIDUAL_FALLBACK;
}

