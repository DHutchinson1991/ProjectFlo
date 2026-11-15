/** First name and a real email are required. Last name and phone are not. */
export function contactReady(responses: { contact_first_name?: unknown; contact_email?: unknown }): boolean {
    const first = String(responses.contact_first_name || '').trim();
    const email = String(responses.contact_email || '').trim();
    return first.length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function contactPhone(value: unknown): string | undefined {
    const phone = String(value || '').trim();
    return phone || undefined;
}
