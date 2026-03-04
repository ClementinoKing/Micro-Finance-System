import { describe, expect, it } from 'vitest';
import {
  applyLoanTypeFilter,
  isClientVisibleForPortfolio,
  isCreditOfficerPortfolioScoped,
  type PortfolioScopeContext,
} from './portfolioScope';

describe('portfolioScope helpers', () => {
  const creditOfficerContext: PortfolioScopeContext = {
    userId: 'user-1',
    role: 'credit_officer',
    creditOfficerLoanType: 'business',
    status: 'active',
  };

  it('marks only active credit_officer as portfolio scoped', () => {
    expect(isCreditOfficerPortfolioScoped(creditOfficerContext)).toBe(true);
    expect(
      isCreditOfficerPortfolioScoped({ ...creditOfficerContext, status: 'inactive' })
    ).toBe(false);
    expect(
      isCreditOfficerPortfolioScoped({ ...creditOfficerContext, role: 'head_of_credit' })
    ).toBe(false);
  });

  it('filters rows by loan product type', () => {
    const rows = [
      { id: '1', type: 'business' },
      { id: '2', type: 'civil' },
      { id: '3', type: null },
    ];

    const filtered = applyLoanTypeFilter(rows, (row) => row.type, 'business');
    expect(filtered).toEqual([{ id: '1', type: 'business' }]);
  });

  it('returns empty set when loan type is missing', () => {
    const rows = [{ id: '1', type: 'business' }];
    const filtered = applyLoanTypeFilter(rows, (row) => row.type, null);
    expect(filtered).toEqual([]);
  });

  it('applies client visibility with created-by OR matching linked portfolio', () => {
    const matchingClientIds = new Set<string>(['client-2']);

    expect(
      isClientVisibleForPortfolio({ id: 'client-1', created_by_user_id: 'user-1' }, matchingClientIds, 'user-1')
    ).toBe(true);

    expect(
      isClientVisibleForPortfolio({ id: 'client-2', created_by_user_id: 'other-user' }, matchingClientIds, 'user-1')
    ).toBe(true);

    expect(
      isClientVisibleForPortfolio({ id: 'client-3', created_by_user_id: 'other-user' }, matchingClientIds, 'user-1')
    ).toBe(false);
  });
});
