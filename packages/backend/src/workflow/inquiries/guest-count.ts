/** A plain positive integer is a studio-confirmed headcount. Ranges and "under" or "plus" answers are not. */
export function confirmedGuestCount(value: unknown): number | null {
    if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const count = Number(trimmed);
    return count > 0 ? count : null;
}

/** Midpoint of a closed range only. Boundaries such as "Under 50" and "300+" are not an estimate. */
export function planningGuestEstimate(range: string | null | undefined): number | null {
    if (!range) return null;
    const match = range.trim().match(/^(\d+)\s*[–-]\s*(\d+)$/);
    if (!match) return null;
    const low = Number(match[1]);
    const high = Number(match[2]);
    if (!Number.isInteger(low) || !Number.isInteger(high) || high < low) return null;
    return Math.round((low + high) / 2);
}

export function confirmedGuestCountFromResponses(responses: unknown): number | null {
    if (!responses || typeof responses !== 'object' || Array.isArray(responses)) return null;
    return confirmedGuestCount((responses as Record<string, unknown>).confirmed_guest_count);
}
