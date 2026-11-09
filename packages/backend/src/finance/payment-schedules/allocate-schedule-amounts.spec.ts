import { allocatePercentAmounts } from '@projectflo/shared';

describe('payment schedule amounts', () => {
    it('makes a 50/50 split of 355.33 add up', () => {
        expect(allocatePercentAmounts(355.33, [50, 50])).toEqual([177.67, 177.66]);
    });

    it('makes a 34/33/33 split add up', () => {
        const amounts = allocatePercentAmounts(355.33, [34, 33, 33]);
        expect(amounts.reduce((sum, amount) => sum + amount, 0)).toBeCloseTo(355.33, 2);
        expect(amounts[0]).toBe(120.81);
    });

    it('does not force a remainder when the percentages are not 100', () => {
        expect(allocatePercentAmounts(100, [25])).toEqual([25]);
    });

    it('returns nothing for an empty schedule', () => {
        expect(allocatePercentAmounts(100, [])).toEqual([]);
    });

    it('keeps a zero total at zero', () => {
        expect(allocatePercentAmounts(0, [50, 50])).toEqual([0, 0]);
    });
});
