function text(responses: Record<string, unknown>, key: string): string {
    const value = responses[key];
    return typeof value === 'string' ? value.trim() : '';
}

function joinName(first: string, last: string): string {
    return [first, last].filter(Boolean).join(' ');
}

/** Earliest submission that names a partner. A later discovery form often has none. */
export function readPartnerFromSubmissions(
    submissions: Array<{ responses: unknown }> | null | undefined,
): string | null {
    if (!submissions?.length) return null;
    for (const submission of submissions) {
        const partner = readPartnerName(submission.responses);
        if (partner) return partner;
    }
    return null;
}

export function readPartnerName(responses: unknown): string | null {
    if (!responses || typeof responses !== 'object' || Array.isArray(responses)) return null;
    const record = responses as Record<string, unknown>;
    const partner = joinName(text(record, 'partner_first_name'), text(record, 'partner_last_name'))
        || text(record, 'partner_name');
    if (partner) return partner;

    if (text(record, 'contact_role').toLowerCase() !== 'other') return null;
    const names = [
        joinName(text(record, 'bride_first_name'), text(record, 'bride_last_name')),
        joinName(text(record, 'bride2_first_name'), text(record, 'bride2_last_name')),
        joinName(text(record, 'groom_first_name'), text(record, 'groom_last_name')),
        joinName(text(record, 'groom2_first_name'), text(record, 'groom2_last_name')),
    ].filter(Boolean);
    return names.length > 0 ? names.join(' & ') : null;
}

export function readVenueFromResponses(responses: unknown): { name: string | null; address: string | null } {
    if (!responses || typeof responses !== 'object' || Array.isArray(responses)) {
        return { name: null, address: null };
    }
    const record = responses as Record<string, unknown>;
    const name = text(record, 'venue_name') || text(record, 'venue_details') || null;
    const address = text(record, 'venue_address') || null;
    return { name, address };
}

/**
 * A name safe to paint on every activity of the day.
 * An area, an unknown place, or a separate reception stays off that stamp.
 */
export function readDayWideVenueFromResponses(responses: unknown): { name: string | null; address: string | null } {
    if (!responses || typeof responses !== 'object' || Array.isArray(responses)) {
        return { name: null, address: null };
    }
    const record = responses as Record<string, unknown>;
    const certainty = typeof record.venue_certainty === 'string' ? record.venue_certainty : '';
    const same = typeof record.reception_same_place === 'string' ? record.reception_same_place : '';
    if (certainty === 'unknown' || certainty === 'area' || certainty === 'unsure') {
        return { name: null, address: null };
    }
    if (same === 'no' || same === 'unsure') return { name: null, address: null };
    return readVenueFromResponses(responses);
}

export function readDayWideVenueFromSubmissions(
    submissions: Array<{ responses: unknown }> | null | undefined,
): { name: string | null; address: string | null } {
    let found = { name: null as string | null, address: null as string | null };
    for (const submission of submissions ?? []) {
        const venue = readDayWideVenueFromResponses(submission.responses);
        if (venue.name) found = venue;
    }
    return found;
}

/** Latest submission that names a venue. A later form often has none. */
export function readVenueFromSubmissions(
    submissions: Array<{ responses: unknown }> | null | undefined,
): { name: string | null; address: string | null } {
    let found = { name: null as string | null, address: null as string | null };
    for (const submission of submissions ?? []) {
        const venue = readVenueFromResponses(submission.responses);
        if (venue.name) found = venue;
    }
    return found;
}

/** Contact name, partner, or both. Skips a partner that repeats the contact. */
export function coupleLabel(
    firstName: string | null | undefined,
    lastName: string | null | undefined,
    partnerName: string | null | undefined,
): string {
    const contact = joinName((firstName ?? '').trim(), (lastName ?? '').trim());
    const partner = (partnerName ?? '').trim();
    if (contact && partner && partner.toLowerCase() !== contact.toLowerCase()) {
        return `${contact} & ${partner}`;
    }
    return contact || partner || 'Client';
}

export function projectNameForCouple(couple: string, eventCategory: string | null | undefined): string {
    const label = couple.trim() || 'Client';
    const category = eventCategory?.trim() || 'Wedding';
    return `${label}'s ${category}`;
}
