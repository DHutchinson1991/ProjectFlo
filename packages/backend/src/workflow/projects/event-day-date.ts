export interface ScheduleDayRef {
    name: string;
    orderIndex: number;
}

/** Calendar date at UTC noon so the stored day does not shift across timezones. */
export function utcNoon(value: Date): Date {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(), 12, 0, 0));
}

export function addUtcDays(value: Date, days: number): Date {
    const next = utcNoon(value);
    next.setUTCDate(next.getUTCDate() + days);
    return next;
}

export function addMinutesToClock(start: string | null | undefined, minutes: number | null | undefined): string | null {
    if (!start || minutes == null || Number.isNaN(minutes)) return null;
    const match = /^(\d{1,2}):(\d{2})$/.exec(start.trim());
    if (!match) return null;
    const total = Number(match[1]) * 60 + Number(match[2]) + minutes;
    if (total < 0) return null;
    const hours = Math.floor(total / 60) % 24;
    const mins = total % 60;
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * Place each cloned day on the wedding date.
 * The day named like "Wedding Day" is the anchor. Other days move by their
 * order difference (rehearsal the day before, brunch the day after).
 * With no event date, every day stays on today.
 */
export function resolveInstanceDayDate(input: {
    dayName: string;
    orderIndex: number;
    days: ScheduleDayRef[];
    eventDate: Date | null;
    today?: Date;
}): Date {
    const today = utcNoon(input.today ?? new Date());
    if (!input.eventDate || Number.isNaN(input.eventDate.getTime())) return today;

    const anchor = utcNoon(input.eventDate);
    const wedding = input.days.find((day) => /wedding/i.test(day.name));
    const anchorOrder = wedding?.orderIndex ?? input.days[0]?.orderIndex ?? 0;
    return addUtcDays(anchor, input.orderIndex - anchorOrder);
}
