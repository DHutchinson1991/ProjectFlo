export const GUEST_UNKNOWN = 'unknown';

export function customerGuestLabel(responses: Record<string, unknown>): string | undefined {
    if (responses.guest_count_state === GUEST_UNKNOWN) return "We're not sure yet";
    const range = typeof responses.guest_count === 'string' ? responses.guest_count.trim() : '';
    return range || undefined;
}

/** Closed ranges only. "Under 50" and "300+" stay words, not a headcount. */
export function planningGuestEstimate(range: string | null | undefined): number | null {
    if (!range) return null;
    const match = range.trim().match(/^(\d+)\s*[–-]\s*(\d+)$/);
    if (!match) return null;
    const low = Number(match[1]);
    const high = Number(match[2]);
    if (!Number.isInteger(low) || !Number.isInteger(high) || high < low) return null;
    return Math.round((low + high) / 2);
}

export function inquiryGuestCount(responses: Record<string, unknown>): string | undefined {
    if (responses.guest_count_state === GUEST_UNKNOWN) return undefined;
    const range = typeof responses.guest_count === 'string' ? responses.guest_count.trim() : '';
    return range || undefined;
}
