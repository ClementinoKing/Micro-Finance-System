import { describe, expect, it } from 'vitest';
import { calculatePercentageChange, calculateRiskPct, classifyRiskSeverity } from './dashboard';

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
});
