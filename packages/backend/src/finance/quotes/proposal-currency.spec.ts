import { formatCurrency, readContractCurrency, readProposalCurrency } from '@projectflo/shared';

describe('readProposalCurrency', () => {
    it('uses the quote currency on the package header when the package record is still USD', () => {
        expect(readProposalCurrency('GBP', 'USD')).toBe('GBP');
    });

    it('keeps the package currency when the proposal has no priced currency yet', () => {
        expect(readProposalCurrency(null, 'EUR')).toBe('EUR');
        expect(readProposalCurrency('  ', 'usd')).toBe('USD');
    });

    it('falls back to pounds when neither side has a currency', () => {
        expect(readProposalCurrency(undefined, null)).toBe('GBP');
    });
});

describe('readContractCurrency', () => {
    it('prints the accepted quote currency when the package record is still USD', () => {
        expect(readContractCurrency('GBP', 'GBP', 'USD')).toBe('GBP');
        expect(formatCurrency(1429.25, readContractCurrency('GBP', 'USD', 'USD'))).toBe('£1,429.25');
    });

    it('prints a second supported currency from the quote, ahead of the estimate and the package', () => {
        expect(readContractCurrency('EUR', 'GBP', 'USD')).toBe('EUR');
        expect(formatCurrency(1429.25, readContractCurrency('EUR', 'GBP', 'USD'))).toBe('€1,429.25');
    });

    it('uses the estimate when the quote has no currency, and pounds when nothing is set', () => {
        expect(readContractCurrency(null, 'EUR', 'USD')).toBe('EUR');
        expect(readContractCurrency('  ', '', null)).toBe('GBP');
    });
});
