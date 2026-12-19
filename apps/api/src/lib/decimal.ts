export function toCents(value: number | string | { toString(): string }): number {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`Invalid monetary amount: ${String(value)}`);
  return Math.round(n * 100);
}

export function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

export function roundMoney(value: number | string | { toString(): string }): number {
  return fromCents(toCents(value));
}

export function isBalanced(debits: number[], credits: number[]): {
  balanced: boolean;
  totalDebit: number;
  totalCredit: number;
} {
  const debitCents = debits.reduce((sum, v) => sum + toCents(v), 0);
  const creditCents = credits.reduce((sum, v) => sum + toCents(v), 0);
  return {
    balanced: debitCents === creditCents && debitCents > 0,
    totalDebit: fromCents(debitCents),
    totalCredit: fromCents(creditCents),
  };
}
