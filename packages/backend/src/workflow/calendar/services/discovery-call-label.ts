/** Couple-facing line such as "Video · Tue, 10 Nov, 10:00". */
export function formatDiscoveryCallLabel(start: Date, timeZone: string, meetingType: string | null): string {
    const method = meetingType === 'PHONE_CALL'
        ? 'Phone'
        : meetingType === 'IN_PERSON'
            ? 'In person'
            : meetingType === 'VIDEO_CALL' || meetingType === 'ONLINE'
                ? 'Video'
                : 'Call';
    const when = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).format(start);
    return `${method} · ${when}`;
}
