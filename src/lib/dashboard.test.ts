import { describe, expect, it } from 'vitest';
import {
  applyProductPortfolioScope,
  calculatePercentageChange,
  calculateRiskPct,
  classifyRiskSeverity,
  dashboardCacheKey,
  type DashboardScope,
} from './dashboard';
import type { UserProfile } from '@/contexts/AuthContext';

describe('dashboard calculations', () => {
  it('handles percentage change with zero previous value', () => {
    expect(calculatePercentageChange(0, 0)).toBe(0);
    expect(calculatePercentageChange(10, 0)).toBe(100);
  });

  it('calculates percentage change correctly for positive and negative movement', () => {
    expect(calculatePercentageChange(110, 100)).toBeCloseTo(10);
    expect(calculatePercentageChange(90, 100)).toBeCloseTo(-10);
  });

  it('calculates risk percentage safely', () => {
    expect(calculateRiskPct(100, 20, 200)).toBeCloseTo(60);
    expect(calculateRiskPct(100, 20, 0)).toBe(0);
  });

  it('classifies risk thresholds', () => {
    expect(classifyRiskSeverity(69.99)).toBe('normal');
    expect(classifyRiskSeverity(70)).toBe('amber');
    expect(classifyRiskSeverity(79.99)).toBe('amber');
    expect(classifyRiskSeverity(80)).toBe('red');
  });

  it('applies product portfolio scope using loan product type', () => {
    const rows = [
      { id: 'loan-1', product: { type: 'business' } },
      { id: 'loan-2', product: { type: 'civil' } },
      { id: 'loan-3', product: { type: null } },
    ];

    const scopedRows = applyProductPortfolioScope(rows, {
      mode: 'product',
      productType: 'business',
    });

    expect(scopedRows.map((row: { id: string }) => row.id)).toEqual(['loan-1']);
  });

  it('returns unfiltered rows for all scope', () => {
    const rows = [
      { id: 'loan-1', product: { type: 'business' } },
      { id: 'loan-2', product: { type: 'civil' } },
    ];

    const scope: DashboardScope = { mode: 'all' };
    const result = applyProductPortfolioScope(rows, scope);

    expect(result).toEqual(rows);
  });

  it('includes dashboard scope in cache key', () => {
    const userProfile: UserProfile = {
      id: 'user-1',
      name: 'Admin User',
      email: 'admin@example.com',
      role: 'admin',
      credit_officer_loan_type: null,
      status: 'active',
    };

    const allKey = dashboardCacheKey(userProfile, { mode: 'all' });
    const businessKey = dashboardCacheKey(userProfile, { mode: 'product', productType: 'business' });
    const civilKey = dashboardCacheKey(userProfile, { mode: 'product', productType: 'civil' });

    expect(allKey).not.toEqual(businessKey);
    expect(businessKey).not.toEqual(civilKey);
    expect(allKey).not.toEqual(civilKey);
  });
});
