import { countActivityCoverage, layoutScheduleDay } from '@projectflo/shared';

export type PlanDateStatus = 'unknown' | 'provisional' | 'confirmed' | 'template';
export type PlanContext = 'moments' | 'people' | 'locations' | 'equipment' | 'crew' | 'films';
export type PlanScope = 'activity' | 'day';

export interface PlanMoment {
    id: number;
    name: string;
    description: string | null;
    durationSeconds: number | null;
    orderIndex: number;
    coverageMode: 'INHERIT' | 'CUSTOM';
    customSlots: string[];
    removed: boolean;
}

export interface PlanPerson {
    id: string;
    subjectId: number | null;
    label: string;
    role: string | null;
    named: boolean;
    count: number | null;
    notes: string | null;
    activityIds: number[];
}

export interface PlanPlace {
    id: string;
    slotId: number | null;
    name: string;
    address: string | null;
    status: string;
    notes: string | null;
    libraryId: number | null;
    activityIds: number[];
}

export interface PlanGear {
    id: string;
    key: string;
    label: string;
    kind: 'camera' | 'microphone' | 'other';
    activityId: number;
    activityName: string;
}

export interface PlanCrewMember {
    id: string;
    slotId: number | null;
    role: string;
    person: string | null;
    filled: boolean;
    activityIds: number[];
}

export interface PlanFilmRef {
    id: string;
    filmId: number | null;
    title: string;
    sceneName: string | null;
    treatment: string | null;
    activityId: number | null;
    href: string | null;
}

export interface PlanActivity {
    id: number;
    dayId: number;
    name: string;
    description: string | null;
    startTime: string | null;
    endTime: string | null;
    startMinutes: number | null;
    durationMinutes: number;
    timed: boolean;
    orderIndex: number;
    sectionId: number | null;
    sectionName: string | null;
    coverageSlots: string[];
    moments: PlanMoment[];
    people: PlanPerson[];
    places: PlanPlace[];
    gear: PlanGear[];
    crew: PlanCrewMember[];
    films: PlanFilmRef[];
    warnings: string[];
}

export interface PlanSection {
    id: number;
    name: string;
    orderIndex: number;
}

export interface PlanKitItem {
    key: string;
    label: string;
}

export interface PlanDay {
    id: number;
    name: string;
    sections: PlanSection[];
    activities: PlanActivity[];
    /** Crew roles on the day, including roles not yet linked to an activity. */
    crew: PlanCrewMember[];
    /** Cameras and microphones available on the day. Availability is not an assignment. */
    kit: PlanKitItem[];
}

export interface PlanItem {
    id: string;
    activityId: number;
    kind: PlanContext;
    label: string;
    detail: string;
    warning: string | null;
}

export function clockMinutes(value?: string | null): number | null {
    if (!value) return null;
    const match = /(\d{1,2}):(\d{2})/.exec(value);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
}

export function formatClock(value?: string | null): string {
    const minutes = clockMinutes(value);
    if (minutes == null) return '';
    const hours = Math.floor(minutes / 60);
    const mins = String(minutes % 60).padStart(2, '0');
    const suffix = hours >= 12 ? 'PM' : 'AM';
    return `${hours % 12 || 12}:${mins} ${suffix}`;
}

export function durationLabel(minutes: number | null | undefined): string {
    if (minutes == null || minutes <= 0) return '';
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours && rest) return `${hours}h ${rest}m`;
    if (hours) return `${hours}h`;
    return `${rest}m`;
}

export function minutesBetween(start?: string | null, end?: string | null, fallback?: number | null): number {
    const from = clockMinutes(start);
    const to = clockMinutes(end);
    if (from != null && to != null) {
        return to >= from ? to - from : to + 24 * 60 - from;
    }
    return fallback && fallback > 0 ? fallback : 0;
}

export function gearLabel(key: string): string {
    const camera = /^camera-(\d+)$/i.exec(key.trim());
    if (camera) return `Camera ${Number(camera[1])}`;
    const audio = /^audio-(\d+)$/i.exec(key.trim());
    if (audio) return `Microphone ${Number(audio[1])}`;
    return key.replace(/[-_]/g, ' ');
}

export function gearKind(key: string): PlanGear['kind'] {
    if (/^camera-\d+$/i.test(key)) return 'camera';
    if (/^audio-\d+$/i.test(key)) return 'microphone';
    return 'other';
}

export function coverageSummary(slots: readonly string[] | null | undefined): {
    cameras: number;
    audio: number;
    label: string;
    missingCamera: boolean;
    state: 'assigned' | 'required' | 'omitted' | 'unset';
} {
    const raw = slots ?? [];
    const counted = countActivityCoverage(raw);
    const omitted = raw.includes('none') && counted.cameras === 0 && counted.audio === 0;
    const cameraRequired = raw.includes('require-camera') && counted.cameras === 0;
    const audioRequired = raw.includes('require-audio') && counted.audio === 0;
    const parts: string[] = [];
    if (counted.cameras) parts.push(counted.cameras === 1 ? '1 camera' : `${counted.cameras} cameras`);
    if (counted.audio) parts.push(counted.audio === 1 ? '1 microphone' : `${counted.audio} microphones`);
    if (cameraRequired) parts.push('camera required');
    if (audioRequired) parts.push('microphone required');
    const missingCamera = !omitted && counted.cameras === 0 && counted.audio > 0;
    const state = omitted ? 'omitted' : parts.length === 0 ? 'unset' : (cameraRequired || audioRequired) && counted.cameras === 0 && counted.audio === 0 ? 'required' : 'assigned';
    return {
        cameras: counted.cameras,
        audio: counted.audio,
        label: omitted ? 'No coverage' : parts.length ? parts.join(' · ') : 'Coverage not set',
        missingCamera,
        state,
    };
}

export function momentCoverage(moment: Pick<PlanMoment, 'coverageMode' | 'customSlots'>, activitySlots: string[]) {
    const custom = moment.coverageMode === 'CUSTOM';
    const slots = custom ? moment.customSlots : activitySlots;
    const summary = coverageSummary(slots);
    return {
        ...summary,
        mode: custom ? 'CUSTOM' as const : 'INHERIT' as const,
        slots,
        label: custom ? `Custom coverage · ${summary.label}` : `Inherits activity coverage · ${summary.label}`,
    };
}

export function personLabel(input: {
    name?: string | null;
    realName?: string | null;
    role?: string | null;
    count?: number | null;
}): { label: string; named: boolean; role: string | null; count: number | null } {
    const role = input.role?.trim() || input.name?.trim() || 'Person';
    const realName = input.realName?.trim() || '';
    const count = input.count && input.count > 1 ? input.count : null;
    const named = Boolean(realName);
    if (!named && count) {
        return { label: `${role} × ${count}`, named: false, role, count };
    }
    if (named && realName.toLowerCase() !== role.toLowerCase()) {
        return { label: `${realName} · ${role}`, named: true, role, count };
    }
    return { label: realName || role, named, role, count };
}

export function peopleSummary(people: Array<Pick<PlanPerson, 'named' | 'count' | 'label'>>): string {
    if (people.length === 0) return 'No people on this activity';
    const groups = people.filter((person) => !person.named && person.count);
    const named = people.filter((person) => person.named || !person.count);
    const parts: string[] = [];
    if (named.length === 1) parts.push(named[0].label);
    else if (named.length > 1) parts.push(`${named.length} named`);
    for (const group of groups) parts.push(group.label);
    return parts.join(' · ');
}

export function treatmentLabel(mode?: string | null): string {
    if (!mode) return 'Scheduled';
    const value = mode.toLowerCase();
    if (value.includes('montage')) return 'Montage';
    if (value.includes('real')) return 'Real-time';
    return mode.replace(/_/g, ' ');
}

export function dateStatusCopy(status: PlanDateStatus, detail?: string | null): { heading: string; detail: string } {
    if (status === 'unknown') {
        return {
            heading: 'Date not confirmed',
            detail: 'These times plan the flow of the day. They are not a booked date, and crew or equipment availability is not checked against them.',
        };
    }
    if (status === 'provisional') {
        return {
            heading: 'Provisional planning date',
            detail: detail
                ? `${detail} is a planning date, not a confirmed event date. Availability is not checked against it.`
                : 'This is a planning date, not a confirmed event date. Availability is not checked against it.',
        };
    }
    if (status === 'template') {
        return {
            heading: 'Package template',
            detail: 'This day belongs to the catalogue. It has no customer event date.',
        };
    }
    const booked = detail?.trim();
    return {
        heading: 'Confirmed event date',
        detail: booked
            ? `${booked} is the booked event date.`
            : 'This is the booked event date.',
    };
}

export interface TimelinePlacement {
    id: number;
    lane: number;
    start: number;
    duration: number;
    short: boolean;
}

export function packTimelineLanes(items: Array<{ id: number; start: number | null; duration: number }>): TimelinePlacement[] {
    const timed = items
        .filter((item): item is { id: number; start: number; duration: number } => item.start != null)
        .map((item) => ({ ...item, duration: Math.max(item.duration, 1) }))
        .sort((left, right) => left.start - right.start || left.duration - right.duration || left.id - right.id);
    const laneEnds: number[] = [];
    return timed.map((item) => {
        const end = item.start + item.duration;
        let lane = laneEnds.findIndex((laneEnd) => laneEnd <= item.start);
        if (lane < 0) {
            lane = laneEnds.length;
            laneEnds.push(end);
        } else {
            laneEnds[lane] = end;
        }
        return { id: item.id, lane, start: item.start, duration: item.duration, short: item.duration < 20 };
    });
}

export function timelineBounds(items: Array<{ start: number | null; duration: number }>): { origin: number; span: number } {
    const timed = items.filter((item): item is { start: number; duration: number } => item.start != null && item.duration > 0);
    if (timed.length === 0) return { origin: 8 * 60, span: 12 * 60 };
    const origin = Math.max(0, Math.min(...timed.map((item) => item.start)) - 30);
    const end = Math.max(...timed.map((item) => item.start + item.duration)) + 30;
    return { origin, span: Math.max(120, end - origin) };
}

export function coverageKit(input: {
    dayEquipment?: Array<{ slot_type?: string | null; track_number?: number | null; equipment?: { item_name?: string | null } | null; name?: string | null }>;
    crewEquipment?: Array<{ category?: string | null; name?: string | null }>;
}): PlanKitItem[] {
    const items: PlanKitItem[] = [];
    const used = new Set<string>();
    const add = (key: string, label: string) => {
        if (used.has(key)) return;
        used.add(key);
        items.push({ key, label });
    };
    const equipment = input.dayEquipment ?? [];
    const cameras = equipment.filter((item) => item.slot_type === 'CAMERA');
    const audio = equipment.filter((item) => item.slot_type === 'AUDIO');
    cameras.forEach((item, index) => {
        const track = item.track_number || index + 1;
        const name = item.equipment?.item_name || item.name;
        add(`camera-${track}`, name ? `Camera ${track} · ${name}` : `Camera ${track}`);
    });
    audio.forEach((item, index) => {
        const track = item.track_number || index + 1;
        const name = item.equipment?.item_name || item.name;
        add(`audio-${track}`, name ? `Microphone ${track} · ${name}` : `Microphone ${track}`);
    });
    const crewCameras = (input.crewEquipment ?? []).filter((item) => item.category === 'CAMERA');
    const crewAudio = (input.crewEquipment ?? []).filter((item) => item.category === 'AUDIO');
    crewCameras.forEach((item, index) => add(`camera-${index + 1}`, item.name ? `Camera ${index + 1} · ${item.name}` : `Camera ${index + 1}`));
    crewAudio.forEach((item, index) => add(`audio-${index + 1}`, item.name ? `Microphone ${index + 1} · ${item.name}` : `Microphone ${index + 1}`));
    return items;
}

function timesOverlap(left: PlanActivity, right: PlanActivity): boolean {
    if (left.startMinutes == null || right.startMinutes == null) return false;
    const leftEnd = left.startMinutes + left.durationMinutes;
    const rightEnd = right.startMinutes + right.durationMinutes;
    return left.startMinutes < rightEnd && right.startMinutes < leftEnd;
}

function exclusiveKeys(activity: PlanActivity): string[] {
    const keys = new Set(activity.coverageSlots);
    for (const moment of activity.moments) {
        if (moment.coverageMode === 'CUSTOM') {
            for (const slot of moment.customSlots) keys.add(slot);
        }
    }
    return [...keys].filter((key) => /^(camera|audio)-\d+$/i.test(key));
}

/** A shared clock time is not a conflict. A conflict is the same exclusive person or kit on both activities. */
export function resourceConflicts(activities: PlanActivity[]): Map<number, string[]> {
    const hits = new Map<number, string[]>();
    const add = (id: number, message: string) => {
        const current = hits.get(id) ?? [];
        if (!current.includes(message)) hits.set(id, [...current, message]);
    };
    const timed = activities.filter((activity) => activity.timed && activity.startMinutes != null);
    for (let index = 0; index < timed.length; index += 1) {
        for (let next = index + 1; next < timed.length; next += 1) {
            const left = timed[index];
            const right = timed[next];
            if (!timesOverlap(left, right)) continue;
            for (const key of exclusiveKeys(left)) {
                if (!exclusiveKeys(right).includes(key)) continue;
                add(left.id, `${gearLabel(key)} is also on ${right.name}`);
                add(right.id, `${gearLabel(key)} is also on ${left.name}`);
            }
            for (const member of left.crew) {
                if (member.slotId == null || !right.crew.some((other) => other.slotId === member.slotId)) continue;
                const message = member.person
                    ? `${member.person} (${member.role}) is also on`
                    : `The ${member.role} slot is also on`;
                add(left.id, `${message} ${right.name}`);
                add(right.id, `${message} ${left.name}`);
            }
        }
    }
    return hits;
}

export type MomentReadiness = {
    sourceStatus: string;
    sourceName: string | null;
    missing: number;
    noDefault: number;
    removed: number;
};

/** One summary for the day. It does not add a warning to every activity. */
export function productionReadiness(days: PlanDay[], moments?: MomentReadiness | null): string[] {
    const activities = days.flatMap((day) => day.activities);
    if (activities.length === 0) return ['No activities on this day.'];
    const notes: string[] = [];
    const conflicts = [...new Set(activities.flatMap((activity) => activity.warnings.filter((warning) => /is also on/i.test(warning))))];
    if (conflicts.length === 1) notes.push(conflicts[0]);
    else if (conflicts.length > 1) notes.push(`${conflicts.length} shared-resource conflicts. ${conflicts[0]}`);
    const summaries = activities.map((activity) => coverageSummary(activity.coverageSlots));
    const required = summaries.filter((summary) => summary.label.includes('required')).length;
    const unset = summaries.filter((summary) => summary.state === 'unset').length;
    const omitted = summaries.filter((summary) => summary.state === 'omitted').length;
    if (required) notes.push(`${required} ${required === 1 ? 'activity still needs' : 'activities still need'} a camera or microphone decision.`);
    if (unset) notes.push(unset === activities.length ? 'Coverage is not set.' : `Coverage is not set on ${unset} activities.`);
    if (omitted) notes.push(`${omitted} ${omitted === 1 ? 'activity has' : 'activities have'} coverage intentionally left off.`);
    if (moments) {
        if (moments.sourceStatus === 'DRAFT') {
            notes.push(`Moment suggestions come from the unpublished blueprint ${moments.sourceName || 'draft'}. They are not added until you apply them.`);
        }
        if (moments.missing) notes.push(`${moments.missing} ${moments.missing === 1 ? 'activity is' : 'activities are'} missing moments from ${moments.sourceStatus === 'PUBLISHED' ? 'the published template' : 'the blueprint this package uses'}.`);
        if (moments.removed) notes.push(`${moments.removed} ${moments.removed === 1 ? 'activity has' : 'activities have'} template moments that were removed on purpose.`);
        if (!moments.missing && moments.noDefault) notes.push(`${moments.noDefault} ${moments.noDefault === 1 ? 'activity has' : 'activities have'} no moment template.`);
    } else {
        const bare = activities.filter((activity) => activity.moments.length === 0);
        if (bare.length === 1) notes.push(`${bare[0].name} has no moments.`);
        else if (bare.length > 1) notes.push(`${bare.length} activities have no moments.`);
    }
    if (!activities.some((activity) => activity.places.length > 0)) notes.push('No activity location is set.');
    return notes;
}

export function overlappingNames(activities: PlanActivity[]): Map<number, string[]> {
    const hits = new Map<number, string[]>();
    const timed = activities.filter((activity) => activity.timed && activity.startMinutes != null);
    for (let index = 0; index < timed.length; index += 1) {
        const left = timed[index];
        const leftEnd = left.startMinutes! + left.durationMinutes;
        for (let next = index + 1; next < timed.length; next += 1) {
            const right = timed[next];
            const rightEnd = right.startMinutes! + right.durationMinutes;
            if (left.startMinutes! < rightEnd && right.startMinutes! < leftEnd) {
                hits.set(left.id, [...(hits.get(left.id) ?? []), right.name]);
                hits.set(right.id, [...(hits.get(right.id) ?? []), left.name]);
            }
        }
    }
    return hits;
}

export interface RailRow {
    kind: 'activity' | 'section';
    id: string;
    activityId: number | null;
    sectionId: number | null;
    label: string;
    timing: string;
    warning: string | null;
    depth: number;
}

export function railRows(day: PlanDay): RailRow[] {
    const chronological = day.activities.map((activity) => ({
        id: activity.id,
        name: activity.name,
        order_index: activity.startMinutes ?? 10000 + activity.orderIndex,
        section_id: activity.sectionId,
    }));
    const sections = day.sections.map((section) => {
        const members = chronological.filter((activity) => activity.section_id === section.id);
        const order = members.length > 0 ? Math.min(...members.map((activity) => activity.order_index)) : 10000 + section.orderIndex;
        return { id: section.id, name: section.name, order_index: order };
    });
    const layout = layoutScheduleDay(chronological, sections);
    const byId = new Map(day.activities.map((activity) => [activity.id, activity]));
    const rows: RailRow[] = [];
    for (const row of layout) {
        if (row.kind === 'activity') {
            const activity = byId.get(row.activity.id);
            if (!activity) continue;
            rows.push(activityRow(activity, 0));
            continue;
        }
        rows.push({
            kind: 'section',
            id: `section-${row.section.id}`,
            activityId: null,
            sectionId: row.section.id,
            label: row.section.name,
            timing: '',
            warning: null,
            depth: 0,
        });
        for (const member of row.activities) {
            const activity = byId.get(member.id);
            if (activity) rows.push(activityRow(activity, 1));
        }
    }
    return rows;
}

function activityRow(activity: PlanActivity, depth: number): RailRow {
    const timing = [formatClock(activity.startTime), durationLabel(activity.durationMinutes)].filter(Boolean).join(' · ');
    return {
        kind: 'activity',
        id: `activity-${activity.id}`,
        activityId: activity.id,
        sectionId: activity.sectionId,
        label: activity.name,
        timing: timing || 'Time not set',
        warning: activity.warnings[0] ?? null,
        depth,
    };
}

export function contextItems(day: PlanDay, activity: PlanActivity | null, context: PlanContext, scope: PlanScope): PlanItem[] {
    const source = scope === 'day' || !activity ? day.activities : [activity];
    if (context === 'moments') {
        return source.flatMap((item) => item.moments.map((moment) => ({
            id: `moment-${moment.id}`,
            activityId: item.id,
            kind: 'moments' as const,
            label: moment.removed ? `${moment.name} · removed` : moment.name,
            detail: [scope === 'day' ? item.name : '', moment.durationSeconds ? `${moment.durationSeconds}s` : '', momentCoverage(moment, item.coverageSlots).label]
                .filter(Boolean)
                .join(' · '),
            warning: moment.removed
                ? 'Removed from the schedule. Linked film edits are kept and marked for review.'
                : momentCoverage(moment, item.coverageSlots).missingCamera ? 'No camera is covering this moment.' : null,
        })));
    }
    if (context === 'people') {
        const seen = new Map<string, PlanItem>();
        for (const item of source) {
            for (const person of item.people) {
                const existing = seen.get(person.id);
                if (existing) {
                    existing.detail = uniqueJoin(existing.detail, item.name);
                    continue;
                }
                seen.set(person.id, {
                    id: person.id,
                    activityId: item.id,
                    kind: 'people',
                    label: person.label,
                    detail: item.name,
                    warning: null,
                });
            }
        }
        return [...seen.values()];
    }
    if (context === 'locations') {
        const seen = new Map<string, PlanItem>();
        for (const item of source) {
            for (const place of item.places) {
                const existing = seen.get(place.id);
                if (existing) {
                    existing.detail = uniqueJoin(existing.detail, item.name);
                    continue;
                }
                seen.set(place.id, {
                    id: place.id,
                    activityId: item.id,
                    kind: 'locations',
                    label: place.name,
                    detail: [item.name, place.status].filter(Boolean).join(' · '),
                    warning: place.status === 'Unconfirmed' ? 'This place is not confirmed.' : null,
                });
            }
        }
        return [...seen.values()];
    }
    if (context === 'equipment') {
        return source.flatMap((item) => item.gear.map((piece) => ({
            id: piece.id,
            activityId: item.id,
            kind: 'equipment' as const,
            label: piece.label,
            detail: item.name,
            warning: null,
        })));
    }
    if (context === 'crew') {
        const seen = new Map<string, PlanItem>();
        for (const item of source) {
            for (const member of item.crew) {
                const existing = seen.get(member.id);
                if (existing) {
                    existing.detail = uniqueJoin(existing.detail, item.name);
                    continue;
                }
                seen.set(member.id, {
                    id: member.id,
                    activityId: item.id,
                    kind: 'crew',
                    label: member.person ? `${member.role} · ${member.person}` : member.role,
                    detail: member.filled ? item.name : `${item.name} · Role not filled`,
                    warning: member.filled ? null : 'This role is not filled.',
                });
            }
        }
        return [...seen.values()];
    }
    const seen = new Map<string, PlanItem>();
    for (const item of source) {
        for (const film of item.films) {
            if (seen.has(film.id)) continue;
            seen.set(film.id, {
                id: film.id,
                activityId: item.id,
                kind: 'films',
                label: film.title,
                detail: [film.sceneName, film.treatment ? treatmentLabel(film.treatment) : '', item.name].filter(Boolean).join(' · '),
                warning: null,
            });
        }
    }
    return [...seen.values()];
}

function uniqueJoin(current: string, next: string): string {
    const parts = current.split(' · ').filter(Boolean);
    if (!parts.includes(next)) parts.push(next);
    return parts.join(' · ');
}

type Loose = Record<string, unknown>;

function record(value: unknown): Loose | null {
    return value && typeof value === 'object' ? value as Loose : null;
}

function text(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function numberValue(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function list(value: unknown): Loose[] {
    return Array.isArray(value) ? value.map(record).filter((item): item is Loose => item != null) : [];
}

function assignmentIds(value: Loose): number[] {
    const assigned = list(value.activity_assignments)
        .map((item) => numberValue(item.package_activity_id) ?? numberValue(item.project_activity_id))
        .filter((id): id is number => id != null);
    const direct = numberValue(value.package_activity_id) ?? numberValue(value.project_activity_id);
    return assigned.length ? assigned : direct != null ? [direct] : [];
}

export interface PlanSource {
    days: unknown[];
    activities: unknown[];
    subjects?: unknown[];
    locations?: unknown[];
    crew?: unknown[];
    films?: unknown[];
    sections?: unknown[];
    catalogue?: boolean;
    /** Day equipment from package contents, keyed by day id. */
    dayEquipment?: Record<string, Array<{ slot_type?: string | null; track_number?: number | null; equipment?: { item_name?: string | null } | null }>>;
}

export function buildPlanDays(source: PlanSource): PlanDay[] {
    const activities = source.activities.map(record).filter((item): item is Loose => item != null);
    const subjects = (source.subjects ?? []).map(record).filter((item): item is Loose => item != null);
    const locations = (source.locations ?? []).map(record).filter((item): item is Loose => item != null);
    const crew = (source.crew ?? []).map(record).filter((item): item is Loose => item != null);
    const films = (source.films ?? []).map(record).filter((item): item is Loose => item != null);
    const extraSections = (source.sections ?? []).map(record).filter((item): item is Loose => item != null);
    const days = source.days.map(record).filter((item): item is Loose => item != null);

    return days.map((day) => {
        const dayId = planDayKey(day);
        const dayActivities = activities
            .filter((activity) => activityDayId(activity) === dayId)
            .map((activity) => toActivity(activity, subjects, locations, crew, films, source.catalogue === true));
        const sectionMap = new Map<number, PlanSection>();
        for (const section of extraSections) {
            const id = numberValue(section.id);
            if (id == null) continue;
            const sectionDay = numberValue(section.project_event_day_id) ?? numberValue(section.package_event_day_id);
            if (sectionDay != null && sectionDay !== dayId) continue;
            sectionMap.set(id, { id, name: text(section.name) || 'Section', orderIndex: numberValue(section.order_index) ?? 0 });
        }
        for (const activity of dayActivities) {
            if (activity.sectionId == null || sectionMap.has(activity.sectionId)) continue;
            sectionMap.set(activity.sectionId, {
                id: activity.sectionId,
                name: activity.sectionName || 'Section',
                orderIndex: activity.orderIndex,
            });
        }
        const conflicts = resourceConflicts(dayActivities);
        for (const activity of dayActivities) {
            for (const message of conflicts.get(activity.id) ?? []) activity.warnings.push(message);
            const coverage = coverageSummary(activity.coverageSlots);
            if (coverage.missingCamera) activity.warnings.push('No camera is covering this activity.');
        }
        const dayCrewRecords = crew.filter((slot) => crewDayId(slot) === dayId);
        const dayCrew = dayCrewRecords.map((slot, index) => crewMember(slot, index, assignmentIds(slot)));
        const equipmentForDay = dayEquipmentRows(day, source.dayEquipment);
        const crewEquipment = dayCrewRecords.flatMap(equipmentOnSlot);
        return {
            id: dayId,
            name: text(day.name) || 'Event day',
            sections: [...sectionMap.values()],
            activities: dayActivities.sort((left, right) => left.orderIndex - right.orderIndex || left.id - right.id),
            crew: dayCrew,
            kit: coverageKit({ dayEquipment: equipmentForDay, crewEquipment }),
        };
    });
}

export function planDayKey(day: unknown): number {
    const row = record(day);
    if (!row) return 0;
    return numberValue(row._joinId) ?? numberValue(row.id) ?? 0;
}

function activityDayId(activity: Loose): number | null {
    return numberValue(activity.package_event_day_id) ?? numberValue(activity.project_event_day_id);
}

function toActivity(
    activity: Loose,
    subjects: Loose[],
    locations: Loose[],
    crew: Loose[],
    films: Loose[],
    catalogue: boolean,
): PlanActivity {
    const id = numberValue(activity.id) ?? 0;
    const section = record(activity.section);
    const startTime = text(activity.start_time);
    const endTime = text(activity.end_time);
    const durationMinutes = minutesBetween(startTime, endTime, numberValue(activity.duration_minutes));
    const slots = Array.isArray(activity.coverage_slots) ? activity.coverage_slots.filter((slot): slot is string => typeof slot === 'string') : [];
    const moments = list(activity.moments).map(toMoment).sort((left, right) => left.orderIndex - right.orderIndex || left.id - right.id);
    return {
        id,
        dayId: activityDayId(activity) ?? 0,
        name: text(activity.name) || 'Activity',
        description: text(activity.description),
        startTime,
        endTime,
        startMinutes: clockMinutes(startTime),
        durationMinutes,
        timed: clockMinutes(startTime) != null && durationMinutes > 0,
        orderIndex: numberValue(activity.order_index) ?? 0,
        sectionId: numberValue(activity.section_id) ?? numberValue(section?.id),
        sectionName: text(section?.name),
        coverageSlots: slots,
        moments,
        people: peopleFor(id, activity, subjects),
        places: placesFor(id, activity, locations),
        gear: slots.filter((key) => /^(camera|audio)-\d+$/i.test(key)).map((key, index) => ({
            id: `gear-${id}-${key}-${index}`,
            key,
            label: gearLabel(key),
            kind: gearKind(key),
            activityId: id,
            activityName: text(activity.name) || 'Activity',
        })),
        crew: crewFor(id, activity, crew),
        films: filmsFor(id, activity, films, catalogue),
        warnings: [],
    };
}

function toMoment(moment: Loose): PlanMoment {
    const slots = Array.isArray(moment.custom_coverage_slots)
        ? moment.custom_coverage_slots.filter((slot): slot is string => typeof slot === 'string')
        : [];
    return {
        id: numberValue(moment.id) ?? 0,
        name: text(moment.name) || 'Moment',
        description: text(moment.description),
        durationSeconds: numberValue(moment.duration_seconds),
        orderIndex: numberValue(moment.order_index) ?? 0,
        coverageMode: moment.coverage_mode === 'CUSTOM' ? 'CUSTOM' : 'INHERIT',
        customSlots: slots,
        removed: Boolean(moment.removed_at),
    };
}

function peopleFor(activityId: number, activity: Loose, subjects: Loose[]): PlanPerson[] {
    const fromCollection = subjects.filter((subject) => assignmentIds(subject).includes(activityId));
    const nested = list(activity.subject_assignments)
        .map((assignment) => record(assignment.project_day_subject) ?? record(assignment.package_day_subject) ?? assignment)
        .filter((subject) => text(subject.name) || text(subject.real_name));
    return uniquePeople([...fromCollection, ...nested]).map((subject) => {
        const roleTemplate = record(subject.role_template);
        const described = personLabel({
            name: text(subject.name),
            realName: text(subject.real_name),
            role: text(subject.role) ?? text(roleTemplate?.role_name),
            count: numberValue(subject.count),
        });
        return {
            id: `person-${numberValue(subject.id) ?? described.label}`,
            subjectId: numberValue(subject.id),
            label: described.label,
            role: described.role,
            named: described.named,
            count: described.count,
            notes: text(subject.notes),
            activityIds: [activityId],
        };
    });
}

function uniquePeople(subjects: Loose[]): Loose[] {
    const seen = new Set<string>();
    const result: Loose[] = [];
    for (const subject of subjects) {
        const key = String(numberValue(subject.id) ?? `${text(subject.name)}-${text(subject.real_name)}`);
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(subject);
    }
    return result;
}

function placesFor(activityId: number, activity: Loose, locations: Loose[]): PlanPlace[] {
    const fromCollection = locations.filter((slot) => assignmentIds(slot).includes(activityId));
    const nested = list(activity.location_assignments)
        .map((assignment) => record(assignment.project_location_slot) ?? record(assignment.package_location_slot) ?? assignment)
        .filter((slot) => text(slot.name) || text(slot.address));
    return uniquePeople([...fromCollection, ...nested]).map((slot) => {
        const library = record(slot.location);
        const libraryId = numberValue(slot.location_id) ?? numberValue(library?.id);
        const confirmed = slot.confirmed === true || text(slot.status)?.toLowerCase() === 'confirmed';
        return {
            id: `place-${numberValue(slot.id) ?? text(slot.name)}`,
            slotId: numberValue(slot.id),
            name: text(slot.name) || text(library?.name) || 'Location',
            address: text(slot.address) ?? text(library?.address),
            status: confirmed ? 'Confirmed' : libraryId ? 'Researched, not confirmed' : 'Unconfirmed',
            notes: text(slot.notes),
            libraryId,
            activityIds: [activityId],
        };
    });
}

function crewDayId(slot: Loose): number | null {
    return numberValue(slot.project_event_day_id)
        ?? numberValue(slot.package_event_day_id)
        ?? numberValue(slot.event_day_template_id);
}

function crewMember(slot: Loose, index: number, activityIds: number[]): PlanCrewMember {
    const roleRecord = record(slot.job_role);
    const personRecord = record(slot.crew);
    const contact = record(personRecord?.contact);
    const person = [text(contact?.first_name), text(contact?.last_name)].filter(Boolean).join(' ')
        || text(personRecord?.name)
        || null;
    const role = text(roleRecord?.display_name) || text(roleRecord?.name) || text(slot.label) || 'Crew role';
    const id = numberValue(slot.id);
    return {
        id: `crew-${id ?? `${role}-${index}`}`,
        role,
        slotId: id,
        person: person && person !== role ? person : null,
        filled: Boolean(person),
        activityIds,
    };
}

function equipmentOnSlot(slot: Loose): Array<{ category: string | null; name: string | null }> {
    return list(slot.equipment).map((link) => {
        const item = record(link.equipment) ?? link;
        return {
            category: text(item.category),
            name: text(item.item_name) || text(item.name),
        };
    });
}

function dayEquipmentRows(
    day: Loose,
    map: PlanSource['dayEquipment'],
): Array<{ slot_type?: string | null; track_number?: number | null; equipment?: { item_name?: string | null } | null }> {
    if (!map) return [];
    const keys = [planDayKey(day), numberValue(day.id), numberValue(day.event_day_template_id), numberValue(record(day.event_day)?.id)]
        .filter((key): key is number => key != null)
        .map(String);
    for (const key of keys) {
        if (map[key]?.length) return map[key];
    }
    const lists = Object.values(map).filter((items) => items.length > 0);
    return lists.length === 1 ? lists[0] : [];
}

function crewFor(activityId: number, activity: Loose, crew: Loose[]): PlanCrewMember[] {
    const fromCollection = crew.filter((slot) => assignmentIds(slot).includes(activityId));
    const nested = list(activity.crew_slot_assignments)
        .map((assignment) => record(assignment.project_crew_slot) ?? record(assignment.package_crew_slot) ?? assignment);
    return [...fromCollection, ...nested].map((slot, index) => crewMember(slot, index, [activityId]));
}

function filmsFor(activityId: number, activity: Loose, films: Loose[], catalogue: boolean): PlanFilmRef[] {
    const refs: PlanFilmRef[] = [];
    const push = (ref: PlanFilmRef) => {
        const sameFilm = refs.findIndex((item) => item.filmId != null && item.filmId === ref.filmId && item.sceneName === ref.sceneName && item.activityId === ref.activityId);
        const unnamedTwin = sameFilm < 0
            ? refs.findIndex((item) => item.activityId === ref.activityId && item.sceneName === ref.sceneName && (item.title === 'Film' || ref.title === 'Film'))
            : -1;
        const existing = sameFilm >= 0 ? sameFilm : unnamedTwin;
        if (existing < 0) {
            refs.push(ref);
            return;
        }
        if (refs[existing].title === 'Film' && ref.title !== 'Film') refs[existing] = ref;
    };
    for (const film of films) {
        const title = text(film.title) || text(record(film.film)?.name) || 'Film';
        const filmId = numberValue(film.id);
        for (const schedule of list(film.scene_schedules)) {
            const scheduledActivity = numberValue(schedule.project_activity_id) ?? numberValue(schedule.package_activity_id);
            if (scheduledActivity != null && scheduledActivity !== activityId) continue;
            if (scheduledActivity == null) continue;
            const scene = record(schedule.scene);
            push({
                id: `film-${filmId}-${numberValue(schedule.id) ?? numberValue(schedule.scene_id) ?? activityId}`,
                filmId,
                title,
                sceneName: text(scene?.name),
                treatment: text(scene?.mode),
                activityId,
                href: filmHref(filmId, catalogue),
            });
        }
    }
    for (const schedule of list(activity.scene_schedules)) {
        const scene = record(schedule.scene);
        const packageFilm = record(schedule.package_film);
        const projectFilm = record(schedule.project_film);
        const film = record(packageFilm?.film) ?? record(projectFilm?.film) ?? record(schedule.film);
        const filmId = numberValue(projectFilm?.id) ?? numberValue(packageFilm?.id) ?? numberValue(film?.id);
        push({
            id: `schedule-film-${filmId ?? refs.length}-${numberValue(scene?.id) ?? activityId}`,
            filmId,
            title: text(projectFilm?.title) || text(record(projectFilm?.film)?.name) || text(packageFilm?.title) || text(film?.name) || 'Film',
            sceneName: text(scene?.name),
            treatment: text(scene?.mode),
            activityId,
            href: filmHref(filmId, catalogue || !projectFilm),
        });
    }
    return refs;
}

function filmHref(filmId: number | null, catalogue: boolean): string | null {
    if (filmId == null) return null;
    return catalogue ? `/films/${filmId}` : `/instance-films/${filmId}`;
}
