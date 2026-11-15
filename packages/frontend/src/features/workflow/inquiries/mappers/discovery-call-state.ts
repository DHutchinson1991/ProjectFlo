export type DiscoveryCallPreference = 'requested' | 'declined' | 'unspecified';

export type DiscoveryCallWorkflowState =
    | 'completed'
    | 'confirmed'
    | 'scheduled'
    | 'client_slot_pending'
    | 'requested_unscheduled'
    | 'declined_unscheduled'
    | 'unspecified_unscheduled';

/**
 * Customer discovery preference from the intake submission.
 * Declined is never treated as a completed discovery call.
 */
export function readDiscoveryCallPreference(
    responses: Record<string, unknown> | null | undefined,
): DiscoveryCallPreference {
    const interest = typeof responses?.discovery_call_interest === 'string'
        ? responses.discovery_call_interest.trim().toLowerCase()
        : '';
    if (interest === 'yes') return 'requested';
    if (interest === 'no') return 'declined';
    return 'unspecified';
}

/** A completed discovery is an outcome the studio wrote down. Blank notes are not an outcome. */
export function readDiscoveryOutcome(notes: string | null | undefined): string | null {
    if (typeof notes !== 'string') return null;
    const text = notes.trim();
    return text.length > 0 ? text : null;
}

export function readDiscoveryCallWorkflowState(input: {
    responses?: Record<string, unknown> | null;
    hasMeetingScheduled: boolean;
    isConfirmed?: boolean;
    outcomeNotes?: string | null;
}): DiscoveryCallWorkflowState {
    if (input.hasMeetingScheduled) {
        if (readDiscoveryOutcome(input.outcomeNotes)) return 'completed';
        if (input.isConfirmed) return 'confirmed';
        return 'scheduled';
    }

    const responses = input.responses ?? {};
    const preference = readDiscoveryCallPreference(responses);
    const reqDate = typeof responses.discovery_call_date === 'string' ? responses.discovery_call_date.trim() : '';
    const reqTime = typeof responses.discovery_call_time === 'string' ? responses.discovery_call_time.trim() : '';
    const hasClientSlot = preference === 'requested'
        && Boolean(reqDate)
        && /^\d{1,2}:\d{2}$/.test(reqTime);

    if (hasClientSlot) return 'client_slot_pending';
    if (preference === 'requested') return 'requested_unscheduled';
    if (preference === 'declined') return 'declined_unscheduled';
    return 'unspecified_unscheduled';
}

/** Completing schedule_discovery_call requires a booked calendar event, not a decline. */
export function discoveryScheduleTaskShouldComplete(input: {
    hasMeetingScheduled: boolean;
    preference?: DiscoveryCallPreference;
}): boolean {
    return input.hasMeetingScheduled === true;
}
