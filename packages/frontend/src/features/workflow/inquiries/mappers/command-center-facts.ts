function text(responses: Record<string, unknown> | null | undefined, key: string): string {
    const value = responses?.[key];
    return typeof value === 'string' ? value.trim() : '';
}

function joinName(first: string, last: string): string {
    return [first, last].filter(Boolean).join(' ');
}

function humanize(value: string): string {
    return value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export function readInquiryStatusLabel(status: string | null | undefined): string {
    const value = status?.trim() || 'New';
    return value.replace(/_/g, ' ');
}

export function readBookerName(
    contact: { first_name?: string | null; last_name?: string | null } | null | undefined,
): string {
    return joinName(contact?.first_name?.trim() || '', contact?.last_name?.trim() || '');
}

function eventDateIso(
    eventDate: string | Date | null | undefined,
    responses: Record<string, unknown> | null | undefined,
): string | null {
    if (eventDate instanceof Date && !Number.isNaN(eventDate.getTime())) {
        return eventDate.toISOString().slice(0, 10);
    }
    if (typeof eventDate === 'string' && eventDate.trim()) {
        return eventDate.trim().slice(0, 10);
    }
    return text(responses, 'wedding_date') || null;
}

export interface CommandCenterFacts {
    bookerName: string;
    statusLabel: string;
    eventType: string | null;
    eventTypeLabel: string | null;
    eventDate: string | null;
    approximateDate: string | null;
    venueName: string | null;
    venueAddress: string | null;
    guestCount: string | null;
    partnerName: string | null;
    coupleNames: string | null;
    birthdayLine: string | null;
    discoverySummary: string | null;
    specialRequests: string | null;
    packageReady: boolean;
}

export function readCommandCenterFacts(input: {
    status?: string | null;
    eventDate?: string | Date | null;
    eventType?: string | null;
    guestCount?: string | null;
    venueName?: string | null;
    venueAddress?: string | null;
    contact?: { first_name?: string | null; last_name?: string | null } | null;
    selectedPackageId?: number | null;
    sourcePackageId?: number | null;
    responses?: Record<string, unknown> | null;
}): CommandCenterFacts {
    const responses = input.responses ?? null;
    const eventType = text(responses, 'event_type') || input.eventType?.trim() || null;
    const venueName = input.venueName?.trim()
        || text(responses, 'venue_name')
        || text(responses, 'venue_details')
        || null;
    const venueAddress = input.venueAddress?.trim()
        || text(responses, 'venue_address')
        || (text(responses, 'venue_name') ? text(responses, 'venue_details') : '')
        || null;
    const guestCount = input.guestCount?.trim() || text(responses, 'guest_count') || null;
    const partnerName = joinName(
        text(responses, 'partner_first_name'),
        text(responses, 'partner_last_name'),
    ) || text(responses, 'partner_name') || null;
    const coupleNames = text(responses, 'contact_role').toLowerCase() === 'other'
        ? [
            joinName(text(responses, 'bride_first_name'), text(responses, 'bride_last_name')),
            joinName(text(responses, 'bride2_first_name'), text(responses, 'bride2_last_name')),
            joinName(text(responses, 'groom_first_name'), text(responses, 'groom_last_name')),
            joinName(text(responses, 'groom2_first_name'), text(responses, 'groom2_last_name')),
        ].filter(Boolean).join(' & ') || null
        : null;
    const discoveryParts = text(responses, 'discovery_call_interest').toLowerCase() === 'yes'
        ? [
            text(responses, 'discovery_call_method'),
            text(responses, 'discovery_call_date'),
            text(responses, 'discovery_call_time'),
        ].filter(Boolean)
        : [];
    const birthdayName = text(responses, 'birthday_person_name');
    const birthdayRelation = text(responses, 'birthday_relation');
    const birthdayLine = birthdayName
        ? `${birthdayName}${birthdayRelation ? ` (${birthdayRelation})` : ''}`
        : text(responses, 'is_birthday_person').toLowerCase() === 'yes'
            ? 'Contact is the birthday person'
            : null;

    return {
        bookerName: readBookerName(input.contact),
        statusLabel: readInquiryStatusLabel(input.status),
        eventType,
        eventTypeLabel: eventType ? humanize(eventType) : null,
        eventDate: eventDateIso(input.eventDate, responses),
        approximateDate: text(responses, 'wedding_date_approx') || null,
        venueName,
        venueAddress,
        guestCount,
        partnerName,
        coupleNames,
        birthdayLine,
        discoverySummary: discoveryParts.length > 0 ? discoveryParts.join(' · ') : (
            text(responses, 'discovery_call_interest').toLowerCase() === 'yes' ? 'Requested' : null
        ),
        specialRequests: text(responses, 'special_requests') || null,
        packageReady: Boolean(input.selectedPackageId || input.sourcePackageId),
    };
}
