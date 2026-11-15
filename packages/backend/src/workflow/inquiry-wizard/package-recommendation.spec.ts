import { budgetCeiling, recommendPackages } from '../../../../../packages/frontend/src/features/workflow/inquiry-wizard/selectors/package-recommendation';

const money = (amount: number) => `£${amount}`;

describe('package recommendations', () => {
    it('does not call a single wedding package a personalised match', () => {
        const result = recommendPackages({
            packages: [{ id: 1, name: 'Wedding Package', price: 2858 }],
            formatPrice: money,
        });
        expect(result.outcome).toBe('available');
        expect(result.recommendedId).toBeNull();
        expect(result.explanation).toMatch(/not a pick from several/i);
        expect(result.packages.map((pkg) => pkg.id)).toEqual([1]);
    });

    it('names a strong match only when one package is inside the budget and another is above it', () => {
        const result = recommendPackages({
            packages: [
                { id: 1, name: 'Wedding Package', price: 2000 },
                { id: 2, name: 'Celebration Package', price: 6000 },
            ],
            budgetLabel: '£1,500 – £2,500',
            formatPrice: money,
        });
        expect(budgetCeiling('£1,500 – £2,500')).toBe(2500);
        expect(result.outcome).toBe('strong_match');
        expect(result.recommendedId).toBe(1);
        expect(result.explanation).toMatch(/inside the range you gave/);
        expect(result.explanation).toMatch(/Celebration Package is £6000, above/);
        expect(result.packages.map((pkg) => pkg.withinBudget)).toEqual([true, false]);
    });

    it('does not pick a favourite when several packages fit, or when no budget was given', () => {
        const priced = [
            { id: 1, name: 'A', price: 1000 },
            { id: 2, name: 'B', price: 4000 },
        ];
        expect(recommendPackages({ packages: priced, budgetLabel: '£500 – £5,000', formatPrice: money }).outcome).toBe('available');
        const open = recommendPackages({ packages: priced, formatPrice: money });
        expect(open.outcome).toBe('available');
        expect(open.recommendedId).toBeNull();
        expect(open.packages.map((pkg) => pkg.id)).toEqual([1, 2]);
        expect(open.explanation).not.toMatch(/cheapest|most expensive/i);
    });

    it('keeps an open-ended budget from marking every package above it', () => {
        expect(budgetCeiling('£15,000+')).toBeNull();
        const result = recommendPackages({
            packages: [{ id: 1, name: 'Wedding Package', price: 2858 }, { id: 2, name: 'B', price: 9000 }],
            budgetLabel: '£15,000+',
            formatPrice: money,
        });
        expect(result.outcome).toBe('available');
        expect(result.packages.every((pkg) => pkg.withinBudget === null)).toBe(true);
    });

    it('recommends a bespoke route when every package is above the budget, and still lists them', () => {
        const result = recommendPackages({
            packages: [
                { id: 1, name: 'Wedding Package', price: 2858 },
                { id: 2, name: 'B', price: 4000 },
            ],
            budgetLabel: '£500 – £800',
            formatPrice: money,
        });
        expect(result.outcome).toBe('bespoke');
        expect(result.recommendedId).toBeNull();
        expect(result.packages).toHaveLength(2);
        expect(result.explanation).toMatch(/Nothing has been selected/i);
    });

    it('recommends a bespoke route when the occasion has no package', () => {
        const result = recommendPackages({ packages: [], formatPrice: money });
        expect(result.outcome).toBe('bespoke');
        expect(result.packages).toHaveLength(0);
        expect(result.explanation).toMatch(/ready-made package/i);
    });

    it('does not name a best fit when another package has no declared price', () => {
        const result = recommendPackages({
            packages: [
                { id: 1, name: 'Wedding Package', price: 2000 },
                { id: 2, name: 'Celebration Package', price: 6000 },
                { id: 3, name: 'Unpriced', price: null },
            ],
            budgetLabel: '£1,500 – £2,500',
            formatPrice: money,
        });
        expect(result.outcome).toBe('available');
        expect(result.recommendedId).toBeNull();
        expect(result.explanation).toMatch(/declared price/i);
        expect(result.packages.find((pkg) => pkg.id === 3)?.note).toMatch(/cannot be applied/i);
    });

    it('changes the outcome when the budget changes and does not require a model', () => {
        const packages = [
            { id: 1, name: 'Wedding Package', price: 2000 },
            { id: 2, name: 'Celebration Package', price: 6000 },
        ];
        const wide = recommendPackages({ packages, budgetLabel: '£1,000 – £8,000', formatPrice: money });
        const narrow = recommendPackages({ packages, budgetLabel: '£1,500 – £2,500', formatPrice: money });
        expect(wide.outcome).toBe('available');
        expect(narrow.outcome).toBe('strong_match');
        expect(narrow.recommendedId).toBe(1);
    });
});
