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

export interface AccountChoiceOption {
    id: number;
    displayName: string | null;
}

/** Nest conflict bodies arrive as a JSON string on the thrown Error. */
export function submitFailureMessage(error: unknown): { message: string; slotTaken: boolean; accounts: AccountChoiceOption[] } {
    const raw = error instanceof Error ? error.message : '';
    let message = 'Failed to submit. Please try again.';
    let status: number | undefined;
    let accountConflict = false;
    let accounts: AccountChoiceOption[] = [];
    try {
        const body = JSON.parse(raw) as {
            statusCode?: number;
            message?: string | string[];
            code?: string;
            accounts?: unknown;
        };
        status = body.statusCode;
        accountConflict = Boolean(body.accounts)
            || (typeof body.code === 'string' && body.code.startsWith('ACCOUNT_'));
        if (Array.isArray(body.accounts)) {
            accounts = body.accounts.flatMap((account) => {
                if (!account || typeof account !== 'object') return [];
                const row = account as { id?: unknown; displayName?: unknown };
                const id = typeof row.id === 'number' ? row.id : Number(row.id);
                if (!Number.isInteger(id) || id <= 0) return [];
                return [{ id, displayName: typeof row.displayName === 'string' ? row.displayName : null }];
            });
        }
        const text = typeof body.message === 'string'
            ? body.message
            : (Array.isArray(body.message) && typeof body.message[0] === 'string' ? body.message[0] : '');
        if (text.trim()) message = text.trim();
    } catch {
        if (raw.trim() && !raw.startsWith('HTTP ')) message = raw;
    }
    return { message, slotTaken: status === 409 && !accountConflict, accounts };
}
