import { buildCustomerSnapshot, readSnapshotInput } from './customer-snapshot';

describe('customer snapshot', () => {
    it('uses only the facts that were given', () => {
        const input = readSnapshotInput({
            booker: 'Alex Morgan',
            intake: {
                event_type: 'wedding',
                partner_first_name: 'Jordan',
                partner_last_name: 'Lee',
                venue_certainty: 'area',
                venue_region: 'Shropshire',
                date_state: 'Unknown',
            },
            discoveryResponses: { must_have_shots: 'the evening speeches' },
            discoverySentiment: { wedding_vibe: ['Intimate'] },
            dateState: 'Unknown',
            eventDate: null,
            eventTimeframe: null,
            eventCategory: 'wedding',
        });
        const text = buildCustomerSnapshot(input);
        expect(text).toContain('Alex Morgan and Jordan Lee are planning a wedding.');
        expect(text).toContain('The date is still unknown.');
        expect(text).toContain('The location they gave is Shropshire.');
        expect(text).toContain('They prefer an intimate wedding atmosphere.');
        expect(text).toContain('They want the evening speeches kept.');
        expect(text).not.toContain('They chose');
        expect(text).not.toMatch(/personality|budget|excited & chatty/i);
    });

    it('reads a stored vibe list and leaves sales assessments out', () => {
        const text = buildCustomerSnapshot(readSnapshotInput({
            booker: 'Rowan Column',
            intake: { event_type: 'wedding', venue_name: 'Combermere Abbey' },
            discoveryResponses: { must_have_shots: 'The evening speeches.' },
            discoverySentiment: {
                wedding_vibe: '["Intimate"]',
                budget_fit: 'A bit of a stretch right now',
                first_impression: 'Guarded',
            },
            dateState: 'Unknown',
            eventDate: new Date('2026-11-15'),
            eventTimeframe: null,
            eventCategory: 'wedding',
        }));
        expect(text).toContain('They prefer an intimate wedding atmosphere.');
        expect(text).toContain('The date is still unknown.');
        expect(text).not.toContain('stretch');
        expect(text).not.toContain('Guarded');
        expect(text).not.toContain('[');
    });

    it('joins more than one chosen atmosphere without treating it as confirmed', () => {
        const text = buildCustomerSnapshot(readSnapshotInput({
            booker: 'Alex Morgan',
            intake: { event_type: 'wedding' },
            discoveryResponses: null,
            discoverySentiment: { wedding_vibe: ['Intimate', 'Relaxed'] },
            dateState: 'Unknown',
            eventDate: null,
            eventTimeframe: null,
            eventCategory: 'wedding',
        }));
        expect(text).toContain('They prefer an intimate and relaxed wedding atmosphere.');
        expect(text).not.toMatch(/confirmed|verified/i);
    });

    it('stays thin when the inquiry has almost nothing', () => {
        const text = buildCustomerSnapshot(readSnapshotInput({
            booker: null,
            intake: {},
            discoveryResponses: null,
            discoverySentiment: null,
            dateState: 'Unknown',
            eventDate: null,
            eventTimeframe: null,
            eventCategory: null,
        }));
        expect(text).toBe('This inquiry is for an event. The date is still unknown. The venue is still unknown.');
    });
});