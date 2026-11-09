/** A yes on the call step only continues when the chosen time is still on the slot list. */
export function discoveryCallSelectionReady(
    responses: Record<string, unknown>,
    slots: { time: string; available: boolean }[],
    loading: boolean,
): boolean {
    const method = responses.discovery_call_method;
    const date = responses.discovery_call_date;
    const time = responses.discovery_call_time;
    if (typeof method !== 'string' || method.trim() === '') return false;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    if (typeof time !== 'string' || time.trim() === '') return false;
    if (loading) return false;
    return slots.some((slot) => slot.available && slot.time === time);
}

/** Nest conflict bodies arrive as a JSON string on the thrown Error. */
export function submitFailureMessage(error: unknown): { message: string; slotTaken: boolean } {
    const raw = error instanceof Error ? error.message : '';
    let message = 'Failed to submit. Please try again.';
    let status: number | undefined;
    try {
        const body = JSON.parse(raw) as { statusCode?: number; message?: string | string[] };
        status = body.statusCode;
        if (typeof body.message === 'string' && body.message.trim()) message = body.message;
        else if (Array.isArray(body.message) && typeof body.message[0] === 'string') message = body.message[0];
    } catch {
        if (raw.trim() && !raw.startsWith('HTTP ')) message = raw;
    }
    return { message, slotTaken: status === 409 };
}
