import { supabase } from './supabase';

export interface MfaFactor {
  id: string;
  factorType: string;
  status: string;
  friendlyName: string | null;
  createdAt: string | null;
}

export interface MfaStatus {
  factors: MfaFactor[];
  currentLevel: string | null;
  nextLevel: string | null;
  mfaRequired: boolean;
  enabled: boolean;
}

function normalizeFactors(raw: any): MfaFactor[] {
  const factors = [
    ...(raw?.totp ?? []),
    ...(raw?.phone ?? []),
  ];

  return factors.map((factor: any) => ({
    id: String(factor.id),
    factorType: String(factor.factor_type ?? factor.factorType ?? 'unknown'),
    status: String(factor.status ?? 'unverified'),
    friendlyName: factor.friendly_name ?? factor.friendlyName ?? null,
    createdAt: factor.created_at ?? factor.createdAt ?? null,
  }));
}

export async function getMfaStatus(): Promise<MfaStatus> {
  const [{ data: factorsData, error: factorsError }, { data: aalData, error: aalError }] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  if (factorsError) {
    throw factorsError;
  }

  if (aalError) {
    throw aalError;
  }

  const factors = normalizeFactors(factorsData);
  const verifiedFactors = factors.filter((factor) => factor.status === 'verified');
  const currentLevel = aalData?.currentLevel ?? null;
  const nextLevel = aalData?.nextLevel ?? null;
  const mfaRequired = verifiedFactors.length > 0 && nextLevel === 'aal2' && currentLevel !== 'aal2';

  return {
    factors,
    currentLevel,
    nextLevel,
    mfaRequired,
    enabled: verifiedFactors.length > 0,
  };
}

export async function enrollTotp(friendlyName: string) {
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName,
    issuer: 'Micro-Finance System',
  });

  if (error) {
    throw error;
  }

  if (!data?.id) {
    throw new Error('Failed to initialize authenticator enrollment');
  }

  return {
    factorId: data.id,
    qrCode: data.totp?.qr_code ?? null,
    secret: data.totp?.secret ?? null,
    uri: data.totp?.uri ?? null,
  };
}

export async function challengeTotp(factorId: string): Promise<string> {
  const { data, error } = await supabase.auth.mfa.challenge({ factorId });
  if (error) {
    throw error;
  }

  if (!data?.id) {
    throw new Error('Unable to create MFA challenge');
  }

  return data.id;
}

export async function verifyTotpChallenge(factorId: string, challengeId: string, code: string) {
  const { data, error } = await supabase.auth.mfa.verify({
    factorId,
    challengeId,
    code,
  });

  if (error) {
    throw error;
  }

  return data;
}

export async function verifyTotpEnrollment(factorId: string, code: string) {
  const challengeId = await challengeTotp(factorId);
  return verifyTotpChallenge(factorId, challengeId, code);
}

function bytesToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashBackupCode(code: string): Promise<string> {
  const normalized = code.trim().toUpperCase();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  return bytesToHex(digest);
}

function randomSegment(length = 4): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((value) => chars[value % chars.length])
    .join('');
}

export function generateBackupCodes(count = 10): string[] {
  const codes = new Set<string>();

  while (codes.size < count) {
    codes.add(`${randomSegment(4)}-${randomSegment(4)}-${randomSegment(4)}`);
  }

  return Array.from(codes);
}

export async function saveBackupCodes(codes: string[]): Promise<void> {
  const hashedCodes = await Promise.all(codes.map((code) => hashBackupCode(code)));
  const { error } = await supabase.rpc('replace_mfa_recovery_codes', {
    p_code_hashes: hashedCodes,
  });

  if (error) {
    throw error;
  }
}

export async function regenerateBackupCodes(count = 10): Promise<string[]> {
  const codes = generateBackupCodes(count);
  await saveBackupCodes(codes);
  return codes;
}

export async function disableAllMfaFactors(): Promise<void> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    throw error;
  }

  const factors = normalizeFactors(data).filter((factor) => factor.status === 'verified' || factor.status === 'unverified');

  for (const factor of factors) {
    const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (unenrollError) {
      throw unenrollError;
    }
  }

  const { error: clearError } = await supabase.rpc('clear_mfa_recovery_codes');
  if (clearError) {
    throw clearError;
  }
}

export async function recoverUsingBackupCode(code: string): Promise<void> {
  const codeHash = await hashBackupCode(code);

  const { data, error } = await supabase.functions.invoke('mfa-recovery-reset', {
    body: { codeHash },
  });

  if (error) {
    throw error;
  }

  if ((data as { error?: string } | null)?.error) {
    throw new Error((data as { error: string }).error);
  }
}
