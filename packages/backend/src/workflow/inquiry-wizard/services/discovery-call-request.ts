export interface DiscoveryCallRequest {
    date: string;
    time: string;
    method?: string;
}

/** A couple asked for a real slot. A decline, or a date without a time, is not a hold. */
export function discoveryCallRequest(responses: unknown): DiscoveryCallRequest | null {
    if (!responses || typeof responses !== 'object' || Array.isArray(responses)) return null;
    const record = responses as Record<string, unknown>;
    if (String(record.discovery_call_interest ?? '').toLowerCase() !== 'yes') return null;
    const date = typeof record.discovery_call_date === 'string' ? record.discovery_call_date : '';
    const time = typeof record.discovery_call_time === 'string' ? record.discovery_call_time : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}:\d{2}$/.test(time)) return null;
    const method = typeof record.discovery_call_method === 'string' ? record.discovery_call_method : undefined;
    return { date, time, method };
}
