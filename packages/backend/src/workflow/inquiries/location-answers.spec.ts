import {
    locationStepReady,
    receptionFieldsWhenSame,
    receptionSummary,
} from '../../../../../packages/frontend/src/features/workflow/inquiry-wizard/selectors/location-answers';

describe('wizard location answers', () => {
    it('lets an unknown place continue and keeps a typed name as proposed input', () => {
        expect(locationStepReady('ceremony', { venue_choice: 'unknown' })).toBe(true);
        expect(locationStepReady('ceremony', { venue_choice: 'venue', venue_name: 'The barn' })).toBe(true);
        expect(locationStepReady('ceremony', { venue_choice: 'venue' })).toBe(false);
        expect(locationStepReady('ceremony', { venue_choice: 'area', venue_region: 'Shropshire' })).toBe(true);
        expect(locationStepReady('ceremony', {})).toBe(false);
    });

    it('reuses a known ceremony and keeps an unknown ceremony unknown for the reception', () => {
        expect(receptionFieldsWhenSame({
            venue_certainty: 'confirmed',
            venue_name: 'Chapel',
            venue_address: 'High Street',
            venue_lat: 52.1,
            venue_lng: -2.2,
        })).toMatchObject({
            reception_certainty: 'confirmed',
            reception_location: 'Chapel',
            reception_lat: 52.1,
            reception_lng: -2.2,
        });
        expect(receptionFieldsWhenSame({ venue_certainty: 'unknown' })).toMatchObject({
            reception_certainty: 'unknown',
            reception_location: '',
            reception_lat: null,
            reception_lng: null,
        });
        expect(receptionFieldsWhenSame({
            venue_certainty: 'proposed',
            venue_name: 'Village hall',
            venue_lat: 52.1,
        })).toMatchObject({
            reception_certainty: 'proposed',
            reception_location: 'Village hall',
            reception_lat: null,
        });
        expect(receptionSummary({ reception_same_place: 'unsure' })).toBe('Not sure yet');
        expect(receptionSummary({
            reception_same_place: 'yes',
            venue_certainty: 'unknown',
        })).toBe('Not decided yet');
    });
});
