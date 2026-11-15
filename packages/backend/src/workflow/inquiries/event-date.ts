export type InquiryDateState = 'Exact' | 'Approximate' | 'Unknown';

export class EventDateRejectedError extends Error {
    readonly code: 'PAST_EVENT_DATE' | 'BEYOND_BOOKING_HORIZON';

    constructor(code: EventDateRejectedError['code'], message: string) {
        super(message);
        this.name = 'EventDateRejectedError';
        this.code = code;
    }
}

export interface ResolvedInquiryDate {
    date_state: InquiryDateState;
    wedding_date: string | null;
    event_timeframe: string | null;
}

const DEFAULT_HORIZON_MONTHS = 36;

function startOfDay(value: Date): Date {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function parseDay(value: string): Date {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return new Date(NaN);
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function isoDay(value: Date): string {
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${day}`;
}

function addMonths(value: Date, months: number): Date {
    const next = new Date(value);
    next.setMonth(next.getMonth() + months);
    return startOfDay(next);
}

function asState(value: string | null | undefined): InquiryDateState | null {
    if (value === 'Exact' || value === 'exact') return 'Exact';
    if (value === 'Approximate' || value === 'approximate') return 'Approximate';
    if (value === 'Unknown' || value === 'unknown') return 'Unknown';
    return null;
}

/**
 * An inquiry date counts as confirmed only when it is an exact day.
 * A missing state with a stored day remains exact so older rows are unchanged.
 */
export function confirmedEventDate(inquiry: {
    wedding_date?: Date | string | null;
    date_state?: string | null;
}): Date | null {
    if (!inquiry.wedding_date) return null;
    const state = asState(inquiry.date_state);
    if (state === 'Approximate' || state === 'Unknown') return null;
    const date = inquiry.wedding_date instanceof Date ? inquiry.wedding_date : new Date(inquiry.wedding_date);
    return Number.isNaN(date.getTime()) ? null : date;
}

export function resolveInquiryEventDate(input: {
    dateState?: string | null;
    exactDate?: string | null;
    timeframe?: string | null;
    previousTimeframe?: string | null;
    source: 'public' | 'studio';
    allowHistorical?: boolean;
    horizonMonths?: number;
    now?: Date;
}): ResolvedInquiryDate {
    const state = asState(input.dateState);
    const timeframe = input.timeframe?.trim() || null;
    const previous = input.previousTimeframe?.trim() || null;
    const keptTimeframe = previous || timeframe;

    if (state === 'Unknown' || (state == null && !input.exactDate && !timeframe)) {
        return { date_state: 'Unknown', wedding_date: null, event_timeframe: keptTimeframe };
    }

    const approximate = state === 'Approximate' || (state == null && Boolean(timeframe) && !input.exactDate);
    if (approximate) {
        return { date_state: 'Approximate', wedding_date: null, event_timeframe: timeframe || previous };
    }

    if (!input.exactDate) {
        return { date_state: 'Unknown', wedding_date: null, event_timeframe: keptTimeframe };
    }

    const parsed = parseDay(input.exactDate);
    if (Number.isNaN(parsed.getTime())) {
        return { date_state: 'Unknown', wedding_date: null, event_timeframe: keptTimeframe };
    }

    const now = startOfDay(input.now ?? new Date());
    const historicalAllowed = input.source === 'studio' && input.allowHistorical === true;
    if (!historicalAllowed && parsed < now) {
        throw new EventDateRejectedError('PAST_EVENT_DATE', 'Choose an event date that is today or later.');
    }

    if (input.source === 'public') {
        const horizon = input.horizonMonths && input.horizonMonths > 0 ? input.horizonMonths : DEFAULT_HORIZON_MONTHS;
        if (parsed > addMonths(now, horizon)) {
            throw new EventDateRejectedError('BEYOND_BOOKING_HORIZON', 'That date is outside the booking horizon.');
        }
    }

    return {
        date_state: 'Exact',
        wedding_date: isoDay(parsed),
        event_timeframe: keptTimeframe,
    };
}
