export function readInquiryEventType(
    eventType: string | { name?: string | null } | null | undefined,
): string | null {
    if (!eventType) return null;
    if (typeof eventType === 'string') {
        const trimmed = eventType.trim();
        return trimmed || null;
    }
    const name = eventType.name?.trim();
    return name || null;
}

export function readGuestCount(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed || null;
}
