export interface WizardVenueFacts {
    name: string | null;
    address: string | null;
    lat: number | null;
    lng: number | null;
}

const EMPTY_VENUE: WizardVenueFacts = { name: null, address: null, lat: null, lng: null };

function asRecord(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
}

function text(record: Record<string, unknown>, key: string): string | null {
    const value = record[key];
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed || null;
}

function coord(record: Record<string, unknown>, key: string): number | null {
    const value = record[key];
    if (value == null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

export function firstFilled(...values: Array<string | null | undefined>): string | null {
    for (const value of values) {
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
}

/** Venue answers live on the wizard submission when no package location slot exists. */
export function venueFromWizardResponses(responses: unknown): WizardVenueFacts {
    const record = asRecord(responses);
    if (!record) return EMPTY_VENUE;
    const venueName = text(record, 'venue_name');
    const venueDetails = text(record, 'venue_details');
    return {
        name: venueName ?? venueDetails ?? text(record, 'ceremony_location'),
        address: text(record, 'venue_address') ?? (venueName ? venueDetails : null),
        lat: coord(record, 'venue_lat'),
        lng: coord(record, 'venue_lng'),
    };
}

export function notesFromWizard(
    inquiryNotes: string | null | undefined,
    responses: Record<string, unknown> | null | undefined,
): string | undefined {
    const direct = typeof inquiryNotes === 'string' ? inquiryNotes.trim() : '';
    if (direct) return direct;
    const record = responses ?? {};
    const special = text(record, 'special_requests');
    if (special) return special;
    return text(record, 'notes') ?? undefined;
}
