export type DiscoveryCallPreference = 'requested' | 'declined' | 'unspecified';

export type DiscoveryCallWorkflowState =
    | 'completed'
    | 'skipped'
    | 'confirmed'
    | 'scheduled'
    | 'client_slot_pending'
    | 'requested_unscheduled'
    | 'declined_unscheduled'
    | 'unspecified_unscheduled';

export type DiscoverySkipRecord = {
    reason: string;
    skippedAt: string;
};

const SKIP_REASON_KEY = 'discovery_skip_reason';
const SKIP_AT_KEY = 'discovery_skipped_at';

export function discoverySkipFromWorkflowStatus(
    workflowStatus: unknown,
): DiscoverySkipRecord | null {
    if (!workflowStatus || typeof workflowStatus !== 'object' || Array.isArray(workflowStatus)) {
        return null;
    }
    const row = workflowStatus as Record<string, unknown>;
    const reason = typeof row[SKIP_REASON_KEY] === 'string' ? row[SKIP_REASON_KEY].trim() : '';
    const skippedAt = typeof row[SKIP_AT_KEY] === 'string' ? row[SKIP_AT_KEY].trim() : '';
    if (!reason || !skippedAt) return null;
    return { reason, skippedAt };
}

export function withDiscoverySkip(
    workflowStatus: unknown,
    reason: string,
    skippedAt: string,
): Record<string, string> {
    const base =
        workflowStatus && typeof workflowStatus === 'object' && !Array.isArray(workflowStatus)
            ? Object.fromEntries(
                Object.entries(workflowStatus as Record<string, unknown>)
                    .filter(([, value]) => typeof value === 'string')
                    .map(([key, value]) => [key, value as string]),
            )
            : {};
    return {
        ...base,
        [SKIP_REASON_KEY]: reason.trim(),
        [SKIP_AT_KEY]: skippedAt,
    };
}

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
    workflowStatus?: unknown;
}): DiscoveryCallWorkflowState {
    if (discoverySkipFromWorkflowStatus(input.workflowStatus)) return 'skipped';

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

/**
 * Completing schedule_discovery_call requires a booked calendar event or an
 * explicit studio skip with a reason. Declined intake alone is not enough.
 */
export function discoveryScheduleTaskShouldComplete(input: {
    hasMeetingScheduled: boolean;
    preference?: DiscoveryCallPreference;
    workflowStatus?: unknown;
}): boolean {
    if (discoverySkipFromWorkflowStatus(input.workflowStatus)) return true;
    return input.hasMeetingScheduled === true;
}
