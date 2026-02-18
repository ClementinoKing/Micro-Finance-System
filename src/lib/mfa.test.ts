import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('./supabase', () => ({
  supabase: {
    rpc: vi.fn(),
    auth: {
      mfa: {},
    },
    functions: {
      invoke: vi.fn(),
    },
  },
}));

import { supabase } from './supabase';
import { generateBackupCodes, hashBackupCode, saveBackupCodes } from './mfa';

const mockedSupabase = supabase as unknown as {
  rpc: ReturnType<typeof vi.fn>;
};

describe('mfa helpers', () => {
  beforeEach(() => {
    mockedSupabase.rpc.mockReset();
    mockedSupabase.rpc.mockResolvedValue({ error: null });
  });

  it('generates unique backup codes with expected format', () => {
    const codes = generateBackupCodes(10);

    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    expect(codes.every((code) => /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code))).toBe(true);
  });

  it('hashBackupCode is deterministic and normalization-aware', async () => {
    const first = await hashBackupCode('abcd-efgh-ijkl');
    const second = await hashBackupCode('ABCD-EFGH-IJKL');

    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
  });

  it('saveBackupCodes sends hashed payload to RPC', async () => {
    const codes = ['ABCD-EFGH-IJKL', 'MNOP-QRST-UVWX'];
    const expectedHashes = await Promise.all(codes.map((code) => hashBackupCode(code)));

    await saveBackupCodes(codes);

    expect(mockedSupabase.rpc).toHaveBeenCalledTimes(1);
    expect(mockedSupabase.rpc).toHaveBeenCalledWith('replace_mfa_recovery_codes', {
      p_code_hashes: expectedHashes,
    });
  });
});
