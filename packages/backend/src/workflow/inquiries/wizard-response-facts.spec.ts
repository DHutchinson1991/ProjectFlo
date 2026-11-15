import { readGuestCount, readInquiryEventType } from '../../../../../packages/frontend/src/features/workflow/inquiries/mappers/read-inquiry-facts';
import { firstFilled, notesFromWizard, slotTextFromWizard, venueFromWizardResponses } from './wizard-response-facts';

describe('wizard response facts', () => {
    it('prefers the venue name and keeps the short address beside it', () => {
        expect(venueFromWizardResponses({
            venue_name: 'Buckatree Hall',
            venue_details: 'Ercall Lane, Telford',
            venue_address: 'Ercall Lane, Telford, TF6 5AL',
            venue_lat: '52.7',
            venue_lng: '-2.5',
        })).toEqual({
            name: 'Buckatree Hall',
            address: 'Ercall Lane, Telford, TF6 5AL',
            lat: 52.7,
            lng: -2.5,
        });
    });

    it('returns an empty venue when the step was skipped', () => {
        expect(venueFromWizardResponses({})).toEqual({
            name: null,
            address: null,
            lat: null,
            lng: null,
        });
        expect(venueFromWizardResponses(null)).toEqual({
            name: null,
            address: null,
            lat: null,
            lng: null,
        });
    });

    it('uses the first filled venue label from the slot, then the wizard', () => {
        expect(firstFilled(null, '  ', 'Buckatree Hall')).toBe('Buckatree Hall');
        expect(firstFilled('Chapel', 'Buckatree Hall')).toBe('Chapel');
    });

    it('copies special requests into notes when the inquiry notes are empty', () => {
        expect(notesFromWizard(undefined, { special_requests: 'Golden hour portraits' })).toBe('Golden hour portraits');
        expect(notesFromWizard('Already saved', { special_requests: 'Ignore' })).toBe('Already saved');
        expect(notesFromWizard('  ', { notes: 'From the notes field' })).toBe('From the notes field');
        expect(notesFromWizard(undefined, {
            package_path: 'assist',
            bespoke_brief: 'A short film of the party.',
            special_requests: 'Please avoid flash.',
        })).toBe('A short film of the party.\n\nPlease avoid flash.');
    });

    it('keeps a proposed name without coordinates and an area without a point', () => {
        expect(venueFromWizardResponses({
            venue_certainty: 'proposed',
            venue_name: 'The barn on the lane',
            venue_lat: 52.1,
            venue_lng: -2.2,
        })).toEqual({
            name: 'The barn on the lane',
            address: null,
            lat: null,
            lng: null,
        });
        expect(venueFromWizardResponses({
            venue_certainty: 'area',
            venue_region: 'Shropshire',
            venue_lat: 52.7,
        })).toEqual({ name: 'Shropshire', address: null, lat: null, lng: null });
        expect(venueFromWizardResponses({ venue_certainty: 'unknown', venue_name: 'Ignored' })).toEqual({
            name: null, address: null, lat: null, lng: null,
        });
    });

    it('writes ceremony and reception text onto the matching slots and skips a library', () => {
        const responses = {
            venue_certainty: 'confirmed',
            venue_name: 'Chapel',
            venue_address: 'High Street',
            reception_same_place: 'no',
            reception_certainty: 'area',
            reception_region: 'Telford',
        };
        expect(slotTextFromWizard(responses, ['Ceremony'])).toEqual({ name: 'Chapel', address: 'High Street' });
        expect(slotTextFromWizard(responses, ['Reception'])).toEqual({ name: 'Telford', address: null });
        expect(slotTextFromWizard({
            venue_certainty: 'unknown',
            reception_same_place: 'yes',
        }, ['Reception'])).toBeNull();
        expect(slotTextFromWizard({
            venue_certainty: 'proposed',
            venue_name: 'Village hall',
            reception_same_place: 'unsure',
        }, ['Reception'])).toBeNull();
    });
});

describe('inquiry list mapper facts', () => {
    it('keeps a string event type and a guest bucket', () => {
        expect(readInquiryEventType('wedding')).toBe('wedding');
        expect(readInquiryEventType('  Birthday  ')).toBe('Birthday');
        expect(readInquiryEventType({ name: 'Wedding' })).toBe('Wedding');
        expect(readInquiryEventType({ name: '  ' })).toBeNull();
        expect(readInquiryEventType(null)).toBeNull();
        expect(readGuestCount('50 – 150')).toBe('50 – 150');
        expect(readGuestCount('   ')).toBeNull();
        expect(readGuestCount(null)).toBeNull();
    });
});
