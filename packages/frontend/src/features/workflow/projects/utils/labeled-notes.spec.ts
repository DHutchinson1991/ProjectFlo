import { notesLookLabeled, parseLabeledNotes } from './labeled-notes';

describe('parseLabeledNotes', () => {
    it('splits Label: value lines into sections', () => {
        const sections = parseLabeledNotes(
            [
                'Planning call: Evening of 2026-02-28 after 18:00.',
                'Access note: Crew vehicle registration for parking.',
                'Temporary booking email routes to Dan.',
            ].join('\n'),
        );

        expect(sections).toEqual([
            { label: 'Planning call', value: 'Evening of 2026-02-28 after 18:00.' },
            { label: 'Access note', value: 'Crew vehicle registration for parking.' },
            { label: '', value: 'Temporary booking email routes to Dan.' },
        ]);
        expect(notesLookLabeled([
            'Planning call: Evening of 2026-02-28 after 18:00.',
            'Access note: Crew vehicle registration for parking.',
        ].join('\n'))).toBe(true);
    });

    it('keeps freeform paragraphs as a single unlabeled block', () => {
        const notes = 'Dave preferred after 18:00.\nExact call time shifted that evening.';
        expect(parseLabeledNotes(notes)).toEqual([
            { label: '', value: 'Dave preferred after 18:00.\nExact call time shifted that evening.' },
        ]);
        expect(notesLookLabeled(notes)).toBe(false);
    });
});
