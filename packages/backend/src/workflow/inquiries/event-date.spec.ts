import { EventDateRejectedError, confirmedEventDate, resolveInquiryEventDate } from './event-date';

const now = new Date('2026-11-12T15:00:00Z');

describe('inquiry event dates', () => {
    it('keeps an exact day and a later confirmation of an earlier season', () => {
        expect(resolveInquiryEventDate({
            dateState: 'exact',
            exactDate: '2027-06-12',
            previousTimeframe: 'Summer 2027',
            source: 'public',
            now,
        })).toEqual({
            date_state: 'Exact',
            wedding_date: '2027-06-12',
            event_timeframe: 'Summer 2027',
        });
    });

    it('stores a season without a confirmed day', () => {
        expect(resolveInquiryEventDate({
            dateState: 'approximate',
            exactDate: '2027-06-01',
            timeframe: 'Summer 2027',
            source: 'public',
            now,
        })).toEqual({
            date_state: 'Approximate',
            wedding_date: null,
            event_timeframe: 'Summer 2027',
        });
    });

    it('stores an unknown date without inventing a day', () => {
        expect(resolveInquiryEventDate({
            dateState: 'unknown',
            exactDate: '2027-06-12',
            previousTimeframe: 'Summer 2027',
            source: 'public',
            now,
        })).toEqual({
            date_state: 'Unknown',
            wedding_date: null,
            event_timeframe: 'Summer 2027',
        });
    });

    it('rejects a past public date and accepts the same date from the studio', () => {
        expect(() => resolveInquiryEventDate({
            dateState: 'exact',
            exactDate: '2026-01-02',
            source: 'public',
            now,
        })).toThrow(EventDateRejectedError);

        expect(resolveInquiryEventDate({
            dateState: 'exact',
            exactDate: '2026-01-02',
            source: 'studio',
            allowHistorical: true,
            now,
        }).wedding_date).toBe('2026-01-02');
    });

    it('rejects a public date beyond the booking horizon', () => {
        expect(() => resolveInquiryEventDate({
            dateState: 'exact',
            exactDate: '2030-01-01',
            source: 'public',
            horizonMonths: 24,
            now,
        })).toThrow(EventDateRejectedError);
    });

    it('uses only exact dates for conflicts and booking', () => {
        expect(confirmedEventDate({ wedding_date: new Date('2027-06-12'), date_state: 'Exact' })?.toISOString().slice(0, 10)).toBe('2027-06-12');
        expect(confirmedEventDate({ wedding_date: new Date('2027-06-01'), date_state: 'Approximate' })).toBeNull();
        expect(confirmedEventDate({ wedding_date: null, date_state: 'Unknown' })).toBeNull();
        expect(confirmedEventDate({ wedding_date: new Date('2027-06-12') })?.toISOString().slice(0, 10)).toBe('2027-06-12');
    });
});
