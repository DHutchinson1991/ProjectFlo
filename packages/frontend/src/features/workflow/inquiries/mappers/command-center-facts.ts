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

export type CommandCenterDateState = 'Exact' | 'Approximate' | 'Unknown';

function asDateState(value: string | null | undefined): CommandCenterDateState | null {
    if (value === 'Exact' || value === 'exact') return 'Exact';
    if (value === 'Approximate' || value === 'approximate') return 'Approximate';
    if (value === 'Unknown' || value === 'unknown') return 'Unknown';
    return null;
}

function eventDateIso(
    eventDate: string | Date | null | undefined,
    dateState: CommandCenterDateState | null,
    responses: Record<string, unknown> | null | undefined,
): string | null {
    // Unknown / Approximate never count as a confirmed event day, even if a placeholder day exists.
    if (dateState === 'Unknown' || dateState === 'Approximate') return null;
    if (eventDate instanceof Date && !Number.isNaN(eventDate.getTime())) {
        return eventDate.toISOString().slice(0, 10);
    }
    if (typeof eventDate === 'string' && eventDate.trim()) {
        return eventDate.trim().slice(0, 10);
    }
    // Only fall back to the submission day when the inquiry itself has no date state saying otherwise.
    if (dateState === 'Exact' || dateState == null) {
        return text(responses, 'wedding_date') || null;
    }
    return null;
}

export interface CommandCenterFacts {
    bookerName: string;
    statusLabel: string;
    eventType: string | null;
    eventTypeLabel: string | null;
    eventDate: string | null;
    dateState: CommandCenterDateState;
    dateStateLabel: string;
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
    packageSelected: boolean;
    accountId: number | null;
    accountLabel: string | null;
}

export function readCommandCenterFacts(input: {
    status?: string | null;
    eventDate?: string | Date | null;
    dateState?: string | null;
    eventTimeframe?: string | null;
    eventType?: string | null;
    guestCount?: string | null;
    venueName?: string | null;
    venueAddress?: string | null;
    contact?: { first_name?: string | null; last_name?: string | null } | null;
    selectedPackageId?: number | null;
    sourcePackageId?: number | null;
    clientId?: number | null;
    client?: { id?: number | null; display_name?: string | null; account_type?: string | null } | null;
    responses?: Record<string, unknown> | null;
}): CommandCenterFacts {
    const responses = input.responses ?? null;
    const dateState = asDateState(input.dateState)
        || asDateState(text(responses, 'date_state'))
        || (input.eventDate || text(responses, 'wedding_date') ? 'Exact' : 'Unknown');
    const eventType = text(responses, 'event_type') || input.eventType?.trim() || null;
    const venueCertainty = text(responses, 'venue_certainty').toLowerCase();
    const venueUnknown = venueCertainty === 'unknown' || venueCertainty === 'unsure';
    const venueName = input.venueName?.trim()
        || (venueUnknown
            ? null
            : venueCertainty === 'area'
                ? text(responses, 'venue_region')
                : (text(responses, 'venue_name') || text(responses, 'venue_details')))
        || null;
    const venueAddress = input.venueAddress?.trim()
        || (venueUnknown || venueCertainty === 'area'
            ? null
            : (text(responses, 'venue_address') || (text(responses, 'venue_name') ? text(responses, 'venue_details') : '')))
        || null;
    const guestCount = input.guestCount?.trim()
        || (text(responses, 'guest_count_state').toLowerCase() === 'unknown'
            ? "We're not sure yet"
            : text(responses, 'guest_count'))
        || null;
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
    const accountId = input.client?.id ?? input.clientId ?? null;
    const accountName = input.client?.display_name?.trim() || null;
    const accountType = input.client?.account_type?.trim() || null;
    const accountLabel = accountId
        ? [accountName || `Account ${accountId}`, accountType].filter(Boolean).join(' · ')
        : null;
    const packageSelected = Boolean(input.selectedPackageId);
    const approximateDate = input.eventTimeframe?.trim()
        || text(responses, 'wedding_date_approx')
        || null;

    return {
        bookerName: readBookerName(input.contact),
        statusLabel: readInquiryStatusLabel(input.status),
        eventType,
        eventTypeLabel: eventType ? humanize(eventType) : null,
        eventDate: eventDateIso(input.eventDate, dateState, responses),
        dateState,
        dateStateLabel: dateState === 'Exact'
            ? 'Exact date'
            : dateState === 'Approximate'
                ? 'Approximate date'
                : 'Date unknown',
        approximateDate,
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
        // Deal readiness can treat a cloned source package as package-on-deal.
        // Selection UI must use packageSelected, not this flag.
        packageReady: Boolean(input.selectedPackageId || input.sourcePackageId),
        packageSelected,
        accountId,
        accountLabel,
    };
}
