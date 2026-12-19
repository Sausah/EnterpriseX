import { describe, expect, it } from 'vitest';
import { fromCents, isBalanced, roundMoney, toCents } from '../src/lib/decimal';

describe('Financial decimal & double-entry helpers', () => {
  it('converts floating point amounts to exact cents without IEEE 754 drift', () => {
    expect(toCents(0.1) + toCents(0.2)).toBe(30);
    expect(fromCents(toCents(0.1) + toCents(0.2))).toBe(0.3);
    expect(roundMoney(123.456)).toBe(123.46);
  });

  it('validates balanced journal entries accurately', () => {
    const res = isBalanced([100.1, 200.2], [300.3]);
    expect(res.balanced).toBe(true);
    expect(res.totalDebit).toBe(300.3);
    expect(res.totalCredit).toBe(300.3);
  });

  it('rejects unbalanced journal entries', () => {
    const res = isBalanced([100.0], [99.99]);
    expect(res.balanced).toBe(false);
  });

  it('rejects zero-value journal entries', () => {
    const res = isBalanced([0], [0]);
    expect(res.balanced).toBe(false);
  });
});
