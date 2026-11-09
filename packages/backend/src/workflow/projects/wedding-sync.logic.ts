import { addUtcDays, utcNoon } from './event-day-date';

export const BOOKING_TASKS_TO_COMPLETE = ['Block Wedding Date', 'Confirm Booking'] as const;

export const POST_BOOKING_PHASES = [
    'Creative_Development',
    'Pre_Production',
    'Production',
    'Post_Production',
    'Delivery',
] as const;

export interface OffsetDates {
    booking: Date | null;
    event: Date | null;
    delivery: Date | null;
}

export interface LibraryTaskRef {
    id: number;
    phase: string;
    trigger_type: string;
    is_task_group: boolean;
    is_active: boolean;
}

export interface CrewSlotRef {
    lead_type: string | null;
    crew_id: number | null;
}

/** All-day wedding instants sit at UTC noon so the calendar day does not slip. */
export function weddingInstant(value: Date): Date {
    return utcNoon(value);
}

export function weddingEventTitle(couple: string): string {
    const name = couple.trim() || 'Wedding';
    return `${name} - Wedding Day`;
}

export function dueDateForOffset(
    offsetDays: number | null | undefined,
    reference: string | null | undefined,
    dates: OffsetDates,
): Date | null {
    if (offsetDays == null || !reference) return null;
    const ref = reference === 'event_date'
        ? dates.event
        : reference === 'booking_date'
            ? (dates.booking ?? dates.event)
            : reference === 'delivery_date'
                ? (dates.delivery ?? dates.event ?? dates.booking)
                : (dates.booking ?? dates.event);
    if (!ref || Number.isNaN(ref.getTime())) return null;
    return addUtcDays(ref, offsetDays);
}

export function shiftsWithEventDate(reference: string | null | undefined): boolean {
    return reference === 'event_date';
}

export function tasksToComplete(names: string[]): string[] {
    const wanted = new Set<string>(BOOKING_TASKS_TO_COMPLETE);
    return names.filter((name) => wanted.has(name));
}

export interface CoverageAssignment {
    activityId: number;
    activityName: string;
    crewId: number;
    jobRoleId: number | null;
}

export interface CoverageLibraryTask extends LibraryTaskRef {
    name: string;
    default_job_role_id: number | null;
}

export interface CoverageTaskPlan<T extends CoverageLibraryTask> {
    task: T;
    assignment: CoverageAssignment;
    key: string;
    name: string;
}

export function coverageTaskKey(libraryId: number, activityId: number, crewId: number): string {
    return `${libraryId}:${activityId}:${crewId}`;
}

/**
 * One production coverage task per assigned crew slot on an activity.
 * Slots with nobody, and library rows aimed at a different role, are skipped.
 */
export function coverageTasksToCreate<T extends CoverageLibraryTask>(
    library: T[],
    assignments: CoverageAssignment[],
    existingKeys: ReadonlySet<string>,
): CoverageTaskPlan<T>[] {
    const tasks = library.filter((task) =>
        task.is_active
        && !task.is_task_group
        && task.phase === 'Production'
        && task.trigger_type === 'per_activity_crew'
        && task.default_job_role_id != null,
    );
    const planned: CoverageTaskPlan<T>[] = [];
    for (const task of tasks) {
        for (const assignment of assignments) {
            if (!assignment.crewId) continue;
            if (assignment.jobRoleId !== task.default_job_role_id) continue;
            const key = coverageTaskKey(task.id, assignment.activityId, assignment.crewId);
            if (existingKeys.has(key)) continue;
            planned.push({
                task,
                assignment,
                key,
                name: `${assignment.activityName} — ${task.name}`,
            });
        }
    }
    return planned;
}

/** Post-booking library rows that are not already on the project. */
export function libraryTasksToCreate<T extends LibraryTaskRef>(library: T[], existingLibraryIds: ReadonlySet<number>): T[] {
    return library.filter((task) =>
        task.is_active
        && !task.is_task_group
        && task.trigger_type === 'always'
        && (POST_BOOKING_PHASES as readonly string[]).includes(task.phase)
        && !existingLibraryIds.has(task.id),
    );
}

/** Videographer, then producer, then anyone already named, then the first slot. */
export function pickLeadSlot<T extends CrewSlotRef>(slots: T[]): T | null {
    return slots.find((slot) => slot.lead_type === 'videographer')
        ?? slots.find((slot) => slot.lead_type === 'producer')
        ?? slots.find((slot) => slot.crew_id != null)
        ?? slots[0]
        ?? null;
}

export function sameUtcDay(left: Date | null | undefined, right: Date | null | undefined): boolean {
    if (!left || !right || Number.isNaN(left.getTime()) || Number.isNaN(right.getTime())) return false;
    return left.toISOString().slice(0, 10) === right.toISOString().slice(0, 10);
}
