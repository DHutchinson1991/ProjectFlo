export interface SnapshotInput {
    booker: string | null;
    partner: string | null;
    eventLabel: string | null;
    birthdayPerson: string | null;
    dateText: string | null;
    venueText: string | null;
    vibe: string | null;
    mustHave: string | null;
}

export function snapshotFingerprint(input: SnapshotInput): string {
    return JSON.stringify(input);
}

export function buildCustomerSnapshot(input: SnapshotInput): string {
    const event = (input.eventLabel || 'event').replace(/_/g, ' ').toLowerCase();
    const article = /^[aeiou]/i.test(event) ? 'an' : 'a';
    const who = [input.booker, input.partner].filter(Boolean).join(' and ');
    const verb = input.partner ? 'are' : 'is';
    const sentences = [
        who ? `${who} ${verb} planning ${article} ${event}.` : `This inquiry is for ${article} ${event}.`,
    ];
    if (input.birthdayPerson) sentences.push(`For ${input.birthdayPerson}.`);
    sentences.push(input.dateText ? `Date ${spokenDate(input.dateText)}.` : 'Date still unknown.');
    sentences.push(input.venueText ? `Venue ${input.venueText}.` : 'Venue still unknown.');
    if (input.vibe) sentences.push(atmosphereSentence(input.vibe, event));
    if (input.mustHave) {
        const kept = mustHaveSentence(input.mustHave);
        if (kept) sentences.push(kept);
    }
    return sentences.join(' ');
}

export function readSnapshotInput(args: {
    booker: string | null;
    intake: Record<string, unknown> | null;
    discoveryResponses: Record<string, unknown> | null;
    discoverySentiment: Record<string, unknown> | null;
    dateState: string | null;
    eventDate: Date | null;
    eventTimeframe: string | null;
    eventCategory: string | null;
    /** Linked ceremony / reception text already resolved on the inquiry. */
    resolvedVenue?: string | null;
}): SnapshotInput {
    const intake = args.intake ?? {};
    const discovery = args.discoveryResponses ?? {};
    const sentiment = args.discoverySentiment ?? {};
    const partner = join(text(intake, 'partner_first_name'), text(intake, 'partner_last_name')) || text(intake, 'partner_name');
    const eventLabel = text(intake, 'event_type') || args.eventCategory;
    const birthday = text(intake, 'birthday_person_name');
    const venue = firstFilled(
        args.resolvedVenue,
        venueFromIntake(intake),
        venueFromStory(text(discovery, 'venue_story')),
    );
    return {
        booker: args.booker,
        partner,
        eventLabel,
        birthdayPerson: birthday,
        dateText: dateText(args.dateState, args.eventDate, args.eventTimeframe, text(intake, 'wedding_date_approx')),
        venueText: venue,
        vibe: vibeLabel(sentiment.wedding_vibe),
        mustHave: shortMustHave(text(discovery, 'must_have_shots')),
    };
}

/** Prefer structured intake venue answers; leave unknown/unsure empty. */
export function venueFromIntake(intake: Record<string, unknown> | null | undefined): string | null {
    const record = intake ?? {};
    const certainty = text(record, 'venue_certainty');
    if (certainty === 'unknown' || certainty === 'unsure') return null;
    if (certainty === 'area') return text(record, 'venue_region');
    return firstFilled(
        text(record, 'venue_name'),
        text(record, 'venue_details'),
        text(record, 'ceremony_location'),
        text(record, 'venue_region'),
    );
}

/**
 * Discovery venue_story is freeform. Take the place line only — before narrative
 * after an em dash, or the first sentence — so the snapshot stays short.
 */
export function venueFromStory(story: string | null | undefined): string | null {
    if (!story) return null;
    const trimmed = story.trim();
    if (!trimmed) return null;
    const beforeDash = trimmed.split(/\s+[—–]\s+/)[0]?.trim() || trimmed;
    const firstSentence = beforeDash.split(/(?<=\.)\s+/)[0]?.trim() || beforeDash;
    const place = firstSentence.replace(/\.$/, '').trim();
    return place || null;
}

function dateText(state: string | null, eventDate: Date | null, timeframe: string | null, approx: string | null): string | null {
    if (state === 'Unknown') return null;
    if (state === 'Approximate') return timeframe || approx;
    if (eventDate && !Number.isNaN(eventDate.getTime())) return eventDate.toISOString().slice(0, 10);
    return timeframe || approx;
}

function vibeLabel(value: unknown): string | null {
    const labels = listed(value);
    return labels.length ? labels.join(', ') : null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function spokenDate(value: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return value;
    const month = MONTHS[Number(match[2]) - 1];
    if (!month) return value;
    return `${Number(match[3])} ${month} ${match[1]}`;
}

function atmosphereSentence(label: string, event: string): string {
    const tones = label.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
    if (!tones.length) return '';
    const weddingLike = /wedding|marriage/.test(event);
    const noun = weddingLike ? 'wedding atmosphere' : 'atmosphere';
    const article = /^[aeiou]/i.test(tones[0]) ? 'an' : 'a';
    if (tones.length === 1) {
        return `They prefer ${article} ${tones[0]} ${noun}.`;
    }
    const last = tones.pop();
    return `They prefer ${article} ${tones.join(', ')} and ${last} ${noun}.`;
}

/** Keep must-haves short; long lists already live under Planning priorities. */
function shortMustHave(value: string | null): string | null {
    if (!value) return null;
    const words = value.replace(/\.+$/, '').trim();
    if (!words) return null;
    if (words.length <= 72) return words;
    const firstChunk = words.split(/[;.]/)[0]?.trim() || words;
    if (firstChunk.length <= 72) return firstChunk;
    return `${firstChunk.slice(0, 69).trim()}…`;
}

function mustHaveSentence(value: string): string | null {
    const words = value.replace(/\.+$/, '').trim();
    if (!words) return null;
    const start = words.charAt(0).toLowerCase() + words.slice(1);
    return `They want ${start} kept.`;
}

function listed(value: unknown): string[] {
    if (Array.isArray(value)) {
        return value.flatMap((item) => listed(item));
    }
    if (typeof value !== 'string') return [];
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmed) as unknown;
            if (Array.isArray(parsed)) return listed(parsed);
        } catch {
            return [trimmed];
        }
    }
    return [trimmed];
}

function text(record: Record<string, unknown>, key: string): string | null {
    const value = record[key];
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed || null;
}

function join(first: string | null, second: string | null): string | null {
    const name = [first, second].filter(Boolean).join(' ');
    return name || null;
}

function firstFilled(...values: Array<string | null | undefined>): string | null {
    for (const value of values) {
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
}
