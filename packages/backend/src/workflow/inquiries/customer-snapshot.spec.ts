import { buildCustomerSnapshot, readSnapshotInput, venueFromStory } from './customer-snapshot';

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
        expect(text).toContain('Date still unknown.');
        expect(text).toContain('Venue Shropshire.');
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
        expect(text).toContain('Date still unknown.');
        expect(text).toContain('Venue Combermere Abbey.');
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
        expect(text).toBe('This inquiry is for an event. Date still unknown. Venue still unknown.');
    });

    it('uses discovery venue_story when intake has no venue (Jackson / Memoirs)', () => {
        const text = buildCustomerSnapshot(readSnapshotInput({
            booker: 'Dave Bishop',
            intake: {},
            discoveryResponses: {
                venue_story:
                    'Memoirs Banqueting, 2 Bradford Place, Walsall, WS1 1PL. Familiar family venue — also hosted Dylan’s baby shower — chosen again for Jackson’s first birthday.',
                must_have_shots:
                    'Entrance; Mickey and Minnie meet-and-greet; games (pass the parcel, Simon Says, children’s dancing, Hokey Cokey, limbo, sweet hunt, balloon swords, glitter tattoos); Happy Birthday song; cake cutting; Polly and Dave with both boys; messages from Polly, Dave, Dylan, grandparents and uncle; friends’ short wishes; Dave dancing and the conga.',
            },
            discoverySentiment: { wedding_vibe: ['Party', 'Relaxed'] },
            dateState: 'Exact',
            eventDate: new Date('2026-03-21'),
            eventTimeframe: null,
            eventCategory: 'birthday',
        }));
        expect(text).toContain('Dave Bishop is planning a birthday.');
        expect(text).toContain('Date 21 March 2026.');
        expect(text).toContain('Venue Memoirs Banqueting, 2 Bradford Place, Walsall, WS1 1PL.');
        expect(text).not.toContain('Venue still unknown');
        expect(text).toContain('They prefer a party and relaxed atmosphere.');
        expect(text).not.toContain('wedding atmosphere');
        expect(text).not.toContain('Mickey and Minnie');
        expect(text).toContain('They want entrance kept.');
    });

    it('prefers a resolved venue over discovery story text', () => {
        const text = buildCustomerSnapshot(readSnapshotInput({
            booker: 'Alex Morgan',
            intake: {},
            discoveryResponses: { venue_story: 'Some other hall — maybe later.' },
            discoverySentiment: null,
            dateState: 'Unknown',
            eventDate: null,
            eventTimeframe: null,
            eventCategory: 'wedding',
            resolvedVenue: 'Combermere Abbey',
        }));
        expect(text).toContain('Venue Combermere Abbey.');
        expect(text).not.toContain('Some other hall');
    });

    it('extracts a short place line from venue_story', () => {
        expect(venueFromStory(
            'Memoirs Banqueting, 2 Bradford Place, Walsall, WS1 1PL. Familiar family venue — also hosted Dylan’s baby shower.',
        )).toBe('Memoirs Banqueting, 2 Bradford Place, Walsall, WS1 1PL');
    });
});
