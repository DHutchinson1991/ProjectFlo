import { prorateToTarget } from './prorate-to-target';

describe('invoice line proration', () => {
  it('returns nothing when there are no categories', () => {
    expect(prorateToTarget([], 177.67)).toEqual([]);
  });

  it('keeps a single line on the invoice amount', () => {
    expect(prorateToTarget([10.004], 10)).toEqual([10]);
  });

  it('pulls an overshoot back onto the largest line', () => {
    const lines = prorateToTarget([10.005, 10.005, 10.005], 30.01);
    expect(lines.reduce((sum, amount) => sum + amount, 0)).toBeCloseTo(30.01, 2);
    expect(lines).toEqual([10.01, 10.01, 9.99]);
  });

  it('leaves lines alone when they already add up', () => {
    const proportion = 177.67 / 355.33;
    const raw = [91.58, 103.79, 80.58, 79.38].map((total) => total * proportion);
    const lines = prorateToTarget(raw, 177.67);
    expect(lines.reduce((sum, amount) => sum + amount, 0)).toBeCloseTo(177.67, 2);
  });
});
