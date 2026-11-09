import {
    coverageTasksToCreate,
    dueDateForOffset,
    libraryTasksToCreate,
    pickLeadSlot,
    tasksToComplete,
    weddingEventTitle,
    weddingInstant,
} from './wedding-sync.logic';

describe('wedding sync', () => {
    const event = new Date('2026-12-12T00:00:00.000Z');
    const booking = new Date('2026-11-07T00:00:00.000Z');

    it('keeps the wedding instant at UTC noon', () => {
        expect(weddingInstant(event).toISOString()).toBe('2026-12-12T12:00:00.000Z');
        expect(weddingInstant(new Date('2026-12-12T23:30:00.000Z')).toISOString()).toBe('2026-12-12T12:00:00.000Z');
    });

    it('titles the calendar event from the couple', () => {
        expect(weddingEventTitle('Mary Jackson & Grace Hopper')).toBe('Mary Jackson & Grace Hopper - Wedding Day');
    });

    it('shifts event-date tasks with the wedding and leaves booking-date tasks put', () => {
        expect(dueDateForOffset(-14, 'event_date', { booking, event, delivery: null })?.toISOString())
            .toBe('2026-11-28T12:00:00.000Z');
        const moved = new Date('2026-12-20T00:00:00.000Z');
        expect(dueDateForOffset(3, 'booking_date', { booking, event: moved, delivery: null })?.toISOString())
            .toBe('2026-11-10T12:00:00.000Z');
        expect(dueDateForOffset(-14, 'event_date', { booking, event: moved, delivery: null })?.toISOString())
            .toBe('2026-12-06T12:00:00.000Z');
    });

    it('completes only the two booking tasks that the wedding itself finishes', () => {
        expect(tasksToComplete([
            'Block Wedding Date',
            'Confirm Deposit Received',
            'Confirm Booking',
            'Send Booking Confirmation',
        ])).toEqual(['Block Wedding Date', 'Confirm Booking']);
    });

    it('creates each post-booking library task once', () => {
        const library = [
            { id: 1, phase: 'Inquiry', trigger_type: 'always', is_task_group: false, is_active: true },
            { id: 2, phase: 'Creative_Development', trigger_type: 'always', is_task_group: false, is_active: true },
            { id: 3, phase: 'Creative_Development', trigger_type: 'per_film', is_task_group: false, is_active: true },
            { id: 4, phase: 'Pre_Production', trigger_type: 'always', is_task_group: true, is_active: true },
            { id: 5, phase: 'Delivery', trigger_type: 'always', is_task_group: false, is_active: true },
            { id: 2, phase: 'Creative_Development', trigger_type: 'always', is_task_group: false, is_active: true },
        ];
        expect(libraryTasksToCreate(library, new Set([2])).map((task) => task.id)).toEqual([5]);
    });

    it('creates one coverage task per assigned activity and matching role', () => {
        const video = {
            id: 8,
            name: 'Video Coverage',
            phase: 'Production',
            trigger_type: 'per_activity_crew',
            is_task_group: false,
            is_active: true,
            default_job_role_id: 3,
        };
        const audio = { ...video, id: 9, name: 'Audio Coverage', default_job_role_id: 4 };
        const film = { ...video, id: 10, name: 'Scene Edit', phase: 'Post_Production', trigger_type: 'per_film_scene' };
        const assignments = [
            { activityId: 1, activityName: 'Ceremony', crewId: 20, jobRoleId: 3 },
            { activityId: 1, activityName: 'Ceremony', crewId: 21, jobRoleId: 4 },
            { activityId: 2, activityName: 'Portraits', crewId: 0, jobRoleId: 3 },
        ];
        const planned = coverageTasksToCreate([video, audio, film], assignments, new Set(['8:1:20']));
        expect(planned.map((row) => row.name)).toEqual(['Ceremony — Audio Coverage']);
        expect(planned[0].assignment.crewId).toBe(21);
        expect(planned[0].key).toBe('9:1:21');
    });

    it('picks the videographer slot before a filled producer slot', () => {
        const slots = [
            { lead_type: 'producer', crew_id: 9 },
            { lead_type: 'videographer', crew_id: null },
            { lead_type: null, crew_id: 4 },
        ];
        expect(pickLeadSlot(slots)).toBe(slots[1]);
        expect(pickLeadSlot([{ lead_type: null, crew_id: null }])?.crew_id).toBeNull();
    });
});
