import { describe, expect, it } from 'vitest';
import { maskStatementUrlToken } from './amortizationStatements';

describe('maskStatementUrlToken', () => {
  it('masks token query parameter in a valid URL', () => {
    const result = maskStatementUrlToken('https://example.com/statement?token=abc123&foo=bar');
    expect(result).toContain('token=%5Bsecure-token%5D');
    expect(result).toContain('foo=bar');
    expect(result).not.toContain('abc123');
  });

  it('masks token query parameter in malformed URLs as fallback', () => {
    const result = maskStatementUrlToken('/statement?token=secret-token-value');
    expect(result).toContain('token=[secure-token]');
    expect(result).not.toContain('secret-token-value');
  });
});
