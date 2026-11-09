import { addMinutesToClock, resolveInstanceDayDate } from './event-day-date';

describe('wedding day dates', () => {
    const days = [
        { name: 'Rehearsal', orderIndex: 0 },
        { name: 'Wedding Day', orderIndex: 1 },
        { name: 'Brunch', orderIndex: 2 },
    ];
    const eventDate = new Date('2026-12-12T00:00:00.000Z');

    it('puts the wedding day on the event date and offsets the others', () => {
        expect(resolveInstanceDayDate({ dayName: 'Wedding Day', orderIndex: 1, days, eventDate }).toISOString())
            .toBe('2026-12-12T12:00:00.000Z');
        expect(resolveInstanceDayDate({ dayName: 'Rehearsal', orderIndex: 0, days, eventDate }).toISOString())
            .toBe('2026-12-11T12:00:00.000Z');
        expect(resolveInstanceDayDate({ dayName: 'Brunch', orderIndex: 2, days, eventDate }).toISOString())
            .toBe('2026-12-13T12:00:00.000Z');
    });

    it('uses the only day as the wedding date', () => {
        const single = [{ name: 'Coverage', orderIndex: 0 }];
        expect(resolveInstanceDayDate({
            dayName: 'Coverage',
            orderIndex: 0,
            days: single,
            eventDate,
        }).toISOString()).toBe('2026-12-12T12:00:00.000Z');
    });

    it('stays on today when the event date is missing', () => {
        const today = new Date('2026-11-07T18:30:00.000Z');
        expect(resolveInstanceDayDate({
            dayName: 'Wedding Day',
            orderIndex: 0,
            days: [{ name: 'Wedding Day', orderIndex: 0 }],
            eventDate: null,
            today,
        }).toISOString()).toBe('2026-11-07T12:00:00.000Z');
    });

    it('builds an end time and wraps past midnight', () => {
        expect(addMinutesToClock('13:00', 60)).toBe('14:00');
        expect(addMinutesToClock('23:30', 60)).toBe('00:30');
        expect(addMinutesToClock('bad', 60)).toBeNull();
        expect(addMinutesToClock(null, 60)).toBeNull();
    });
});
