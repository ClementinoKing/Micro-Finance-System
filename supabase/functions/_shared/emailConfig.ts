const DEFAULT_FROM_EMAIL = 'noreply@micro-finance-system.example';
const DEFAULT_FROM_NAME = 'Micro-Finance System';

export function getFromEmail(): string {
  return (
    Deno.env.get('MICRO_FINANCE_FROM_EMAIL')?.trim() ||
    Deno.env.get('FROM_EMAIL')?.trim() ||
    Deno.env.get('EMAIL_FROM')?.trim() ||
    DEFAULT_FROM_EMAIL
  );
}

export function getFromName(): string {
  return Deno.env.get('MICRO_FINANCE_FROM_NAME')?.trim() || DEFAULT_FROM_NAME;
}
