import { customerPriorities, nextReceptionSlot, readBookingBrief, withBookingBrief } from './booking-brief';

describe('booking brief', () => {
    it('keeps customer priorities and leaves sales notes out', () => {
        const priorities = customerPriorities({
            must_have_shots: 'The first dance',
            objections: 'Comparing two other studios',
            budget_fit: 'A bit of a stretch right now',
            solution_notes: 'Private: they are comparing two studios.',
        });
        expect(priorities).toEqual([{ label: 'Must-have moments', text: 'The first dance' }]);
    });

    it('stores the brief beside the package snapshot without removing package fields', () => {
        const stored = withBookingBrief(
            { package_id: 1, package_name: 'Wedding Package', currency: 'USD' },
            {
                captured_at: '2026-11-15T10:00:00.000Z',
                snapshot: 'Avery Field and Quinn are planning a wedding.',
                priorities: [],
                ceremony: null,
                reception: null,
                receptionState: 'different',
            },
        );
        expect(stored.package_id).toBe(1);
        expect(stored.currency).toBe('USD');
        expect(readBookingBrief(stored)?.snapshot).toBe('Avery Field and Quinn are planning a wedding.');
    });

    it('adds a reception slot when the package only has the ceremony, and does not add one when the reception is already there', () => {
        const ceremonyOnly = [{ name: 'Telford and Wrekin', location_number: 1, project_event_day_id: 9 }];
        expect(nextReceptionSlot({
            receptionState: 'different',
            receptionName: 'Hawkstone Hall',
            existing: ceremonyOnly,
        })).toEqual({ project_event_day_id: 9, location_number: 2 });

        expect(nextReceptionSlot({
            receptionState: 'different',
            receptionName: 'Hawkstone Hall',
            existing: [...ceremonyOnly, { name: 'Hawkstone Hall', location_number: 2, project_event_day_id: 9 }],
        })).toBeNull();

        expect(nextReceptionSlot({
            receptionState: 'same',
            receptionName: 'Hawkstone Hall',
            existing: ceremonyOnly,
        })).toBeNull();
    });

    it('does not invent a slot when the day already has five locations', () => {
        const existing = [1, 2, 3, 4, 5].map((location_number) => ({
            name: `Place ${location_number}`,
            location_number,
            project_event_day_id: 9,
        }));
        expect(nextReceptionSlot({
            receptionState: 'different',
            receptionName: 'Hawkstone Hall',
            existing,
        })).toBeNull();
    });
});
