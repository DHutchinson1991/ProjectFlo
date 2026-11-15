import { coupleLabel, projectNameForCouple, readDayWideVenueFromResponses, readPartnerFromSubmissions, readPartnerName, readVenueFromResponses } from './couple-name';

describe('couple name', () => {
    it('joins the booker and partner', () => {
        const partner = readPartnerName({
            partner_first_name: 'Grace',
            partner_last_name: 'Hopper',
        });
        expect(coupleLabel('Mary', 'Jackson', partner)).toBe('Mary Jackson & Grace Hopper');
        expect(projectNameForCouple('Mary Jackson & Grace Hopper', 'Wedding')).toBe("Mary Jackson & Grace Hopper's Wedding");
    });

    it('does not repeat a partner who is the same person', () => {
        expect(coupleLabel('Mary', 'Jackson', 'Mary Jackson')).toBe('Mary Jackson');
    });

    it('uses the contact alone when there is no partner', () => {
        expect(readPartnerName({ contact_role: 'bride' })).toBeNull();
        expect(coupleLabel('Mary', 'Jackson', null)).toBe('Mary Jackson');
    });

    it('reads both names when the booker is not one of the couple', () => {
        expect(readPartnerName({
            contact_role: 'other',
            bride_first_name: 'Mary',
            bride_last_name: 'Jackson',
            groom_first_name: 'Grace',
            groom_last_name: 'Hopper',
        })).toBe('Mary Jackson & Grace Hopper');
    });

    it('keeps the partner from the intake when a later form has none', () => {
        expect(readPartnerFromSubmissions([
            { responses: { partner_first_name: 'Grace', partner_last_name: 'Hopper' } },
            { responses: { call_notes: 'Thursday at 10' } },
        ])).toBe('Grace Hopper');
        expect(readPartnerFromSubmissions([{ responses: { contact_role: 'bride' } }])).toBeNull();
    });

    it('ignores empty and non-object responses', () => {
        expect(readPartnerName(null)).toBeNull();
        expect(readPartnerName('Grace')).toBeNull();
        expect(readVenueFromResponses({ venue_name: 'Buckatree Hall Hotel', venue_address: 'Telford' })).toEqual({
            name: 'Buckatree Hall Hotel',
            address: 'Telford',
        });
        expect(coupleLabel('', '', null)).toBe('Client');
        expect(projectNameForCouple('Client', null)).toBe("Client's Wedding");
    });

    it('does not paint an area, an unknown place, or a different reception across the day', () => {
        expect(readDayWideVenueFromResponses({
            venue_certainty: 'confirmed',
            venue_name: 'Chapel',
            venue_address: 'High Street',
            reception_same_place: 'yes',
        })).toEqual({ name: 'Chapel', address: 'High Street' });
        expect(readDayWideVenueFromResponses({
            venue_certainty: 'area',
            venue_region: 'Shropshire',
            venue_name: 'Shropshire',
        })).toEqual({ name: null, address: null });
        expect(readDayWideVenueFromResponses({
            venue_certainty: 'confirmed',
            venue_name: 'Chapel',
            reception_same_place: 'no',
        })).toEqual({ name: null, address: null });
    });
});
