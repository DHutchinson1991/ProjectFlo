import { confirmedGuestCount, planningGuestEstimate } from './guest-count';

describe('guest counts', () => {
    it.each([
        ['Under 50', null],
        ['Under 30', null],
        ['50 – 150', 100],
        ['150 – 300', 225],
        ['30 – 80', 55],
        ['80 – 150', 115],
        ['300+', null],
        ['150+', null],
        ['2 people', null],
        ['unknown', null],
        ['', null],
    ])('plans %s as %s and never treats it as confirmed', (range, estimate) => {
        expect(planningGuestEstimate(range)).toBe(estimate);
        expect(confirmedGuestCount(range)).toBeNull();
    });

    it('accepts only a plain positive integer as a confirmed headcount', () => {
        expect(confirmedGuestCount('120')).toBe(120);
        expect(confirmedGuestCount(80)).toBe(80);
        expect(confirmedGuestCount('0')).toBeNull();
        expect(confirmedGuestCount('50 – 150')).toBeNull();
        expect(confirmedGuestCount('Under 50')).toBeNull();
    });
});
