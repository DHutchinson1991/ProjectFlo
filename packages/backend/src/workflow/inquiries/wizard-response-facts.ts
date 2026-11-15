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
    const certainty = text(record, 'venue_certainty');
    if (certainty === 'unknown' || certainty === 'unsure') return EMPTY_VENUE;
    if (certainty === 'area') {
        return { name: text(record, 'venue_region'), address: null, lat: null, lng: null };
    }
    const venueName = text(record, 'venue_name');
    const venueDetails = text(record, 'venue_details');
    const named = {
        name: venueName ?? venueDetails ?? text(record, 'ceremony_location'),
        address: text(record, 'venue_address') ?? (venueName ? venueDetails : null),
    };
    if (certainty === 'proposed') {
        return { ...named, lat: null, lng: null };
    }
    return { ...named, lat: coord(record, 'venue_lat'), lng: coord(record, 'venue_lng') };
}

/** Text for one schedule slot. Never includes coordinates, and never invents a place. */
export function slotTextFromWizard(
    responses: Record<string, unknown>,
    activityNames: string[],
): { name: string; address: string | null } | null {
    const names = activityNames.map((name) => name.toLowerCase());
    const receptionSlot = names.some((name) => name.includes('reception'));
    const same = text(responses, 'reception_same_place');
    if (receptionSlot && (same === 'yes' || same === 'no' || same === 'unsure')) {
        if (same === 'unsure') return null;
        if (same === 'yes') {
            if (text(responses, 'venue_certainty') === 'unknown') return null;
            return ceremonySlotText(responses);
        }
        return placeText(responses, 'reception_certainty', 'reception_region', 'reception_location', 'reception_details', 'reception_location_address');
    }
    if (!receptionSlot && names.length === 0 && (same === 'no' || same === 'unsure')) return null;
    return ceremonySlotText(responses);
}

function ceremonySlotText(responses: Record<string, unknown>): { name: string; address: string | null } | null {
    const certainty = text(responses, 'venue_certainty');
    if (certainty === 'unknown' || certainty === 'unsure') return null;
    const placed = placeText(responses, 'venue_certainty', 'venue_region', 'venue_name', 'venue_details', 'venue_address');
    if (placed || certainty) return placed;
    return named(text(responses, 'ceremony_location'), text(responses, 'ceremony_location_address'));
}

function placeText(
    responses: Record<string, unknown>,
    certaintyKey: string,
    regionKey: string,
    nameKey: string,
    detailsKey: string,
    addressKey: string,
): { name: string; address: string | null } | null {
    const certainty = text(responses, certaintyKey);
    if (certainty === 'unknown' || certainty === 'unsure') return null;
    if (certainty === 'area') return named(text(responses, regionKey), null);
    return named(text(responses, nameKey) ?? text(responses, detailsKey), text(responses, addressKey));
}

function named(name: string | null, address: string | null): { name: string; address: string | null } | null {
    if (!name) return null;
    return { name, address };
}

export function notesFromWizard(
    inquiryNotes: string | null | undefined,
    responses: Record<string, unknown> | null | undefined,
): string | undefined {
    const direct = typeof inquiryNotes === 'string' ? inquiryNotes.trim() : '';
    if (direct) return direct;
    const record = responses ?? {};
    const brief = record.package_path === 'assist' ? text(record, 'bespoke_brief') : null;
    const special = text(record, 'special_requests');
    const parts = [brief, special].filter((part): part is string => Boolean(part));
    if (parts.length) return parts.join('\n\n');
    return text(record, 'notes') ?? undefined;
}
