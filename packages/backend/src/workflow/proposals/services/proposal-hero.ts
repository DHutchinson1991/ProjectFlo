/** The old wedding hero, before the brand template was used. */
export function isStoredMrAndMrsTitle(title: string, lastName: string): boolean {
    const surname = lastName.trim();
    if (!surname) return false;
    return title.trim() === `Mr & Mrs ${surname}`;
}

/**
 * Wedding titles follow the brand template, the same path unknown event types use.
 * `{client_name}` is the couple when a partner is named, otherwise the contact.
 */
export function resolveHeroTitle(
    eventType: string,
    firstName: string,
    lastName: string,
    clientName: string,
    heroTitleTemplate?: string,
): string {
    const vars: Record<string, string> = {
        client_name: clientName,
        first_name: firstName,
        last_name: lastName,
        event_type: eventType,
    };
    switch (eventType.toLowerCase()) {
        case 'birthday':
            return `${firstName}'s Birthday Celebration`;
        case 'corporate':
            return `${firstName} ${lastName} – Corporate Event`;
        case 'anniversary':
            return `The ${lastName} Anniversary`;
        case 'engagement':
            return `${firstName} & Partner's Engagement`;
        case 'bar mitzvah':
        case 'bat mitzvah':
            return `${firstName}'s ${eventType}`;
        default:
            if (heroTitleTemplate) {
                return heroTitleTemplate.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] || `{${key}}`);
            }
            return `${clientName}'s ${eventType}`;
    }
}
