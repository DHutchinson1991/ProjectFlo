import { readGuestCount, readInquiryEventType } from '../../../../../packages/frontend/src/features/workflow/inquiries/mappers/read-inquiry-facts';
import { firstFilled, notesFromWizard, venueFromWizardResponses } from './wizard-response-facts';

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
