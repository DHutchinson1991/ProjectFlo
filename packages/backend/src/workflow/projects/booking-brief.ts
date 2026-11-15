/**
 * Customer knowledge frozen when an inquiry becomes a project.
 * Stored beside the package snapshot. It is not a schedule and not package scope.
 */

export type BookedPlace = {
    role: 'ceremony' | 'reception';
    customerText: string | null;
    name: string | null;
    address: string | null;
    locationId: number | null;
    label: string | null;
    identity: string | null;
    identityNote: string | null;
};

export type BookingPriority = { label: string; text: string };

export type BookingBrief = {
    captured_at: string;
    snapshot: string;
    priorities: BookingPriority[];
    ceremony: BookedPlace | null;
    reception: BookedPlace | null;
    receptionState: 'same' | 'different' | 'unsure' | 'unset';
};

const PRIORITY_FIELDS: Array<[string, string]> = [
    ['venue_story', 'Venue'],
    ['couple_story', 'Their story'],
    ['most_excited', 'Most excited about'],
    ['must_have_shots', 'Must-have moments'],
    ['camera_comfort', 'Camera comfort'],
    ['style_preferences', 'Film style'],
    ['final_questions', 'Questions they asked'],
];

export function customerPriorities(responses: Record<string, unknown> | null): BookingPriority[] {
    const source = responses ?? {};
    return PRIORITY_FIELDS.flatMap(([key, label]) => {
        const value = source[key];
        const textValue = Array.isArray(value)
            ? value.filter((item) => typeof item === 'string' && item.trim()).join(', ')
            : typeof value === 'string' ? value.trim() : '';
        return textValue ? [{ label, text: textValue }] : [];
    });
}

export function placeCertainty(location: {
    identity_status: string | null;
    precision?: string | null;
    lat?: number | null;
    suggested_lat?: number | null;
} | null): { label: string | null; identity: string | null } {
    if (!location) return { label: null, identity: null };
    const approximate = location.identity_status === 'approximate'
        || (location.precision === 'APPROXIMATE' && location.lat == null && location.suggested_lat == null);
    if (approximate) return { label: 'Approximate', identity: location.identity_status };
    if (location.identity_status === 'discrepancy') return { label: 'Needs review', identity: 'discrepancy' };
    if (location.identity_status === 'verified') return { label: 'Verified', identity: 'verified' };
    if (location.identity_status === 'studio_confirmed') return { label: 'Studio pin kept', identity: 'studio_confirmed' };
    if (location.identity_status === 'needs_review') return { label: 'Needs review', identity: 'needs_review' };
    return { label: location.identity_status ? 'Needs review' : null, identity: location.identity_status };
}

export function receptionState(samePlace: string | null): BookingBrief['receptionState'] {
    if (samePlace === 'yes') return 'same';
    if (samePlace === 'no') return 'different';
    if (samePlace === 'unsure') return 'unsure';
    return 'unset';
}

export function readBookingBrief(snapshot: unknown): BookingBrief | null {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
    const brief = (snapshot as { booking_brief?: unknown }).booking_brief;
    if (!brief || typeof brief !== 'object' || Array.isArray(brief)) return null;
    const raw = brief as Partial<BookingBrief>;
    if (typeof raw.snapshot !== 'string') return null;
    return {
        captured_at: typeof raw.captured_at === 'string' ? raw.captured_at : '',
        snapshot: raw.snapshot,
        priorities: Array.isArray(raw.priorities) ? raw.priorities.filter(isPriority) : [],
        ceremony: isPlace(raw.ceremony) ? raw.ceremony : null,
        reception: isPlace(raw.reception) ? raw.reception : null,
        receptionState: raw.receptionState === 'same' || raw.receptionState === 'different' || raw.receptionState === 'unsure'
            ? raw.receptionState
            : 'unset',
    };
}

export function withBookingBrief(snapshot: unknown, brief: BookingBrief): Record<string, unknown> {
    const base = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
        ? { ...(snapshot as Record<string, unknown>) }
        : {};
    return { ...base, booking_brief: brief };
}

type SlotRow = { name: string | null; location_number: number; project_event_day_id: number };

/**
 * A second venue is recorded as its own location slot, with no activities.
 * It is not a new package location and it does not add coverage.
 */
export function nextReceptionSlot(args: {
    receptionState: BookingBrief['receptionState'];
    receptionName: string | null;
    existing: SlotRow[];
}): { project_event_day_id: number; location_number: number } | null {
    if (args.receptionState !== 'different') return null;
    const name = args.receptionName?.trim();
    if (!name) return null;
    const dayId = args.existing[0]?.project_event_day_id;
    if (!dayId) return null;
    const onDay = args.existing.filter((slot) => slot.project_event_day_id === dayId);
    const names = onDay.map((slot) => (slot.name || '').trim().toLowerCase());
    if (names.includes(name.toLowerCase())) return null;
    const used = new Set(onDay.map((slot) => slot.location_number));
    for (let number = 1; number <= 5; number += 1) {
        if (!used.has(number)) return { project_event_day_id: dayId, location_number: number };
    }
    return null;
}

export function venueNote(role: 'Ceremony' | 'Reception', label: string | null, identityNote: string | null): string {
    return [role, label, identityNote].filter(Boolean).join('. ').replace(/\s+\./g, '.').trim();
}

function isPriority(value: unknown): value is BookingPriority {
    if (!value || typeof value !== 'object') return false;
    const row = value as BookingPriority;
    return typeof row.label === 'string' && typeof row.text === 'string';
}

function isPlace(value: unknown): value is BookedPlace {
    if (!value || typeof value !== 'object') return false;
    const row = value as BookedPlace;
    return row.role === 'ceremony' || row.role === 'reception';
}
