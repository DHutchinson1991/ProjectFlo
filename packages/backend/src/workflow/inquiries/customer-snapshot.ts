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
    if (input.birthdayPerson) sentences.push(`The day is for ${input.birthdayPerson}.`);
    sentences.push(input.dateText ? `The date they gave is ${spokenDate(input.dateText)}.` : 'The date is still unknown.');
    sentences.push(input.venueText ? `The location they gave is ${input.venueText}.` : 'The venue is still unknown.');
    if (input.vibe) sentences.push(atmosphereSentence(input.vibe));
    if (input.mustHave) sentences.push(mustHaveSentence(input.mustHave));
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
}): SnapshotInput {
    const intake = args.intake ?? {};
    const discovery = args.discoveryResponses ?? {};
    const sentiment = args.discoverySentiment ?? {};
    const partner = join(text(intake, 'partner_first_name'), text(intake, 'partner_last_name')) || text(intake, 'partner_name');
    const eventLabel = text(intake, 'event_type') || args.eventCategory;
    const birthday = text(intake, 'birthday_person_name');
    const venue = text(intake, 'venue_certainty') === 'unknown' || text(intake, 'venue_certainty') === 'unsure'
        ? null
        : text(intake, 'venue_certainty') === 'area'
            ? text(intake, 'venue_region')
            : text(intake, 'venue_name') || text(intake, 'venue_details') || text(intake, 'ceremony_location') || text(intake, 'venue_region');
    return {
        booker: args.booker,
        partner,
        eventLabel,
        birthdayPerson: birthday,
        dateText: dateText(args.dateState, args.eventDate, args.eventTimeframe, text(intake, 'wedding_date_approx')),
        venueText: venue,
        vibe: vibeLabel(sentiment.wedding_vibe),
        mustHave: text(discovery, 'must_have_shots'),
    };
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

function atmosphereSentence(label: string): string {
    const tones = label.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
    if (tones.length === 1) return `They prefer ${atmosphere(tones[0])}.`;
    const last = tones.pop();
    const article = /^[aeiou]/i.test(tones[0]) ? 'an' : 'a';
    return `They prefer ${article} ${tones.join(', ')} and ${last} wedding atmosphere.`;
}

function atmosphere(tone: string): string {
    const word = tone.trim().toLowerCase();
    const article = /^[aeiou]/i.test(word) ? 'an' : 'a';
    return `${article} ${word} wedding atmosphere`;
}

function mustHaveSentence(value: string): string {
    const words = value.replace(/\.+$/, '').trim();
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
