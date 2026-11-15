export type LocationChoice = 'venue' | 'area' | 'unknown';
export type ReceptionSamePlace = 'yes' | 'no' | 'unsure';

const CEREMONY = {
    choice: 'venue_choice',
    certainty: 'venue_certainty',
    name: 'venue_name',
    details: 'venue_details',
    address: 'venue_address',
    lat: 'venue_lat',
    lng: 'venue_lng',
    region: 'venue_region',
} as const;

const RECEPTION = {
    choice: 'reception_choice',
    certainty: 'reception_certainty',
    name: 'reception_location',
    details: 'reception_details',
    address: 'reception_location_address',
    lat: 'reception_lat',
    lng: 'reception_lng',
    region: 'reception_region',
} as const;

export function locationFields(place: 'ceremony' | 'reception') {
    return place === 'reception' ? RECEPTION : CEREMONY;
}

function text(record: Record<string, unknown>, key: string): string {
    const value = record[key];
    return typeof value === 'string' ? value.trim() : '';
}

/** A location step can continue once the visitor has picked a choice and filled what that choice asks for. */
export function locationStepReady(place: 'ceremony' | 'reception', responses: Record<string, unknown>): boolean {
    const fields = locationFields(place);
    const choice = text(responses, fields.choice);
    if (choice === 'unknown') return true;
    if (choice === 'area') return text(responses, fields.region).length > 0;
    if (choice === 'venue') return text(responses, fields.name).length > 0 || text(responses, fields.details).length > 0;
    return false;
}

/** Yes reuses the ceremony answer. An unknown ceremony stays unknown for the reception too. */
export function receptionFieldsWhenSame(responses: Record<string, unknown>): Record<string, unknown> {
    const certainty = text(responses, 'venue_certainty');
    const cleared = {
        reception_location: '',
        reception_details: '',
        reception_location_address: '',
        reception_lat: null,
        reception_lng: null,
        reception_region: null,
    };
    if (certainty !== 'confirmed' && certainty !== 'proposed' && certainty !== 'area') {
        return { reception_certainty: 'unknown', ...cleared };
    }
    if (certainty === 'area') {
        return {
            ...cleared,
            reception_certainty: 'area',
            reception_region: text(responses, 'venue_region') || null,
        };
    }
    return {
        ...cleared,
        reception_certainty: certainty,
        reception_location: text(responses, 'venue_name') || text(responses, 'venue_details'),
        reception_details: text(responses, 'venue_details'),
        reception_location_address: certainty === 'confirmed' ? text(responses, 'venue_address') : '',
        reception_lat: certainty === 'confirmed' ? responses.venue_lat ?? null : null,
        reception_lng: certainty === 'confirmed' ? responses.venue_lng ?? null : null,
    };
}

export function receptionFieldsWhenUnsure(): Record<string, unknown> {
    return {
        reception_certainty: 'unsure',
        reception_choice: null,
        reception_location: '',
        reception_details: '',
        reception_location_address: '',
        reception_lat: null,
        reception_lng: null,
        reception_region: null,
    };
}

export function ceremonySummary(responses: Record<string, unknown>): string | undefined {
    const certainty = text(responses, 'venue_certainty');
    if (certainty === 'unknown') return 'Not decided yet';
    if (certainty === 'area') return text(responses, 'venue_region') || undefined;
    const name = text(responses, 'venue_name') || text(responses, 'venue_details');
    if (!name) return undefined;
    if (certainty === 'proposed') return `${name} (proposed)`;
    return name;
}

export function receptionSummary(responses: Record<string, unknown>): string | undefined {
    const same = text(responses, 'reception_same_place');
    if (same === 'unsure') return 'Not sure yet';
    if (same === 'yes' && text(responses, 'venue_certainty') === 'unknown') return 'Not decided yet';
    if (same === 'yes') return ceremonySummary(responses);
    const certainty = text(responses, 'reception_certainty');
    if (certainty === 'unknown') return 'Not decided yet';
    if (certainty === 'area') return text(responses, 'reception_region') || undefined;
    const name = text(responses, 'reception_location') || text(responses, 'reception_details');
    if (!name) return undefined;
    if (certainty === 'proposed') return `${name} (proposed)`;
    return name;
}
