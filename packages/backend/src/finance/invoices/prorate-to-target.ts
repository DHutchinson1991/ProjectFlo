import { roundMoney } from '../shared/pricing.utils';

/**
 * Round each part to pence, then move any leftover onto the largest part
 * so the lines still add up to the invoice amount.
 */
export function prorateToTarget(parts: number[], target: number): number[] {
  if (parts.length === 0) return [];
  const rounded = parts.map((part) => roundMoney(part));
  const drift = roundMoney(target - rounded.reduce((sum, amount) => sum + amount, 0));
  if (drift === 0) return rounded;

  let index = 0;
  for (let i = 1; i < rounded.length; i += 1) {
    if (Math.abs(rounded[i]) >= Math.abs(rounded[index])) index = i;
  }
  rounded[index] = roundMoney(rounded[index] + drift);
  return rounded;
}
