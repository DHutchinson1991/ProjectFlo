import { readCommandCenterFacts, readInquiryStatusLabel } from '../../../../../packages/frontend/src/features/workflow/inquiries/mappers/command-center-facts';

const booker = { first_name: 'Ada', last_name: 'Lovelace' };

describe('command center event facts', () => {
    it('shows the bride, partner, exact date, venue, guests, and status New', () => {
        const facts = readCommandCenterFacts({
            status: 'New',
            eventDate: '2026-11-14T00:00:00.000Z',
            eventType: 'wedding',
            guestCount: '50 – 150',
            venueName: 'Buckatree Hall Hotel',
            venueAddress: 'Ercall Lane, Wrockwardine',
            contact: booker,
            selectedPackageId: 1,
            responses: {
                event_type: 'wedding',
                contact_role: 'bride',
                partner_first_name: 'Grace',
                partner_last_name: 'Hopper',
                lead_source: 'Instagram',
            },
        });

        expect(facts.bookerName).toBe('Ada Lovelace');
        expect(facts.statusLabel).toBe('New');
        expect(facts.eventTypeLabel).toBe('Wedding');
        expect(facts.eventDate).toBe('2026-11-14');
        expect(facts.approximateDate).toBeNull();
        expect(facts.venueName).toBe('Buckatree Hall Hotel');
        expect(facts.venueAddress).toBe('Ercall Lane, Wrockwardine');
        expect(facts.guestCount).toBe('50 – 150');
        expect(facts.partnerName).toBe('Grace Hopper');
        expect(facts.coupleNames).toBeNull();
        expect(facts.packageReady).toBe(true);
    });

    it('shows the bride and groom when someone else booked the wedding', () => {
        const facts = readCommandCenterFacts({
            status: 'New',
            eventDate: '2026-06-06',
            eventType: 'wedding',
            guestCount: '150 – 300',
            venueName: 'The Assembly Rooms',
            contact: { first_name: 'Pat', last_name: 'Lee' },
            responses: {
                event_type: 'wedding',
                contact_role: 'other',
                contact_role_custom: 'Wedding Planner',
                bride_first_name: 'Ada',
                bride_last_name: 'Lovelace',
                groom_first_name: 'Grace',
                groom_last_name: 'Hopper',
            },
        });

        expect(facts.bookerName).toBe('Pat Lee');
        expect(facts.partnerName).toBeNull();
        expect(facts.coupleNames).toBe('Ada Lovelace & Grace Hopper');
        expect(facts.guestCount).toBe('150 – 300');
        expect(facts.venueName).toBe('The Assembly Rooms');
        expect(facts.statusLabel).toBe('New');
    });

    it('keeps the season label beside the stored date', () => {
        const facts = readCommandCenterFacts({
            status: 'New',
            eventDate: '2027-06-01',
            contact: booker,
            responses: {
                event_type: 'wedding',
                wedding_date: '2027-06-01',
                wedding_date_approx: 'Summer 2027',
                contact_role: 'groom',
                partner_first_name: 'Grace',
                partner_last_name: 'Hopper',
            },
        });

        expect(facts.eventDate).toBe('2027-06-01');
        expect(facts.approximateDate).toBe('Summer 2027');
        expect(facts.partnerName).toBe('Grace Hopper');
        expect(facts.venueName).toBeNull();
        expect(facts.guestCount).toBeNull();
    });

    it('keeps contact and date when the optional steps were skipped', () => {
        const facts = readCommandCenterFacts({
            status: 'New',
            eventDate: '2026-09-12',
            eventType: 'wedding',
            contact: booker,
            responses: {
                event_type: 'wedding',
                wedding_date: '2026-09-12',
                contact_role: 'bride',
                package_path: 'pick',
            },
        });

        expect(facts.bookerName).toBe('Ada Lovelace');
        expect(facts.eventDate).toBe('2026-09-12');
        expect(facts.eventTypeLabel).toBe('Wedding');
        expect(facts.statusLabel).toBe('New');
        expect(facts.venueName).toBeNull();
        expect(facts.guestCount).toBeNull();
        expect(facts.partnerName).toBeNull();
        expect(facts.packageReady).toBe(false);
        expect(facts.discoverySummary).toBeNull();
    });

    it('keeps a requested discovery call on the card without treating it as booked', () => {
        const facts = readCommandCenterFacts({
            status: 'New',
            eventDate: '2026-11-14',
            contact: booker,
            responses: {
                event_type: 'wedding',
                discovery_call_interest: 'yes',
                discovery_call_method: 'Video',
                discovery_call_date: '2026-11-10',
                discovery_call_time: '10:00',
            },
        });

        expect(facts.discoverySummary).toBe('Video · 2026-11-10 · 10:00');
        expect(facts.statusLabel).toBe('New');
    });

    it('shows the booker as the birthday person', () => {
        const facts = readCommandCenterFacts({
            status: 'New',
            eventDate: '2026-04-02',
            guestCount: 'Under 30',
            venueName: 'Home',
            contact: { first_name: 'Sam', last_name: 'Rivera' },
            responses: {
                event_type: 'birthday',
                is_birthday_person: 'yes',
            },
        });

        expect(facts.bookerName).toBe('Sam Rivera');
        expect(facts.eventTypeLabel).toBe('Birthday');
        expect(facts.birthdayLine).toBe('Contact is the birthday person');
        expect(facts.coupleNames).toBeNull();
        expect(facts.guestCount).toBe('Under 30');
        expect(facts.venueName).toBe('Home');
        expect(facts.statusLabel).toBe('New');
    });

    it('shows the birthday person and relation when booking for someone else', () => {
        const facts = readCommandCenterFacts({
            status: 'New',
            eventDate: '2026-11-20',
            guestCount: '30 – 80',
            venueName: 'The Assembly Rooms',
            contact: { first_name: 'Sam', last_name: 'Rivera' },
            responses: {
                event_type: 'birthday',
                is_birthday_person: 'no',
                birthday_person_name: 'Noah Lee',
                birthday_relation: 'Parent',
            },
        });

        expect(facts.bookerName).toBe('Sam Rivera');
        expect(facts.birthdayLine).toBe('Noah Lee (Parent)');
        expect(facts.venueName).toBe('The Assembly Rooms');
        expect(facts.guestCount).toBe('30 – 80');
        expect(facts.eventTypeLabel).toBe('Birthday');
    });

    it('falls back to the wizard venue and guest bucket when the inquiry columns are empty', () => {
        const facts = readCommandCenterFacts({
            status: null,
            contact: booker,
            responses: {
                venue_name: 'Buckatree Hall Hotel',
                venue_details: 'Ercall Lane',
                guest_count: '50 – 150',
                event_type: 'wedding',
            },
        });

        expect(facts.statusLabel).toBe('New');
        expect(facts.venueName).toBe('Buckatree Hall Hotel');
        expect(facts.venueAddress).toBe('Ercall Lane');
        expect(facts.guestCount).toBe('50 – 150');
    });

    it('turns underscored statuses into readable labels', () => {
        expect(readInquiryStatusLabel('Discovery_Call')).toBe('Discovery Call');
        expect(readInquiryStatusLabel('')).toBe('New');
        expect(readInquiryStatusLabel(undefined)).toBe('New');
    });
});
