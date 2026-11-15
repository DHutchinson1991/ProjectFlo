import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    buildPlanDays,
    contextItems,
    coverageSummary,
    dateStatusCopy,
    momentCoverage,
    packTimelineLanes,
    peopleSummary,
    personLabel,
    productionReadiness,
    railRows,
} from './event-plan-model';

describe('event plan model', () => {
    it('stacks overlapping activities and keeps a short activity readable', () => {
        const lanes = packTimelineLanes([
            { id: 1, start: 12 * 60, duration: 60 },
            { id: 2, start: 12 * 60 + 30, duration: 30 },
            { id: 3, start: 14 * 60, duration: 10 },
        ]);
        assert.equal(lanes.find((lane) => lane.id === 1)?.lane, 0);
        assert.equal(lanes.find((lane) => lane.id === 2)?.lane, 1);
        assert.equal(lanes.find((lane) => lane.id === 3)?.short, true);
    });

    it('describes a guest group without turning the count into named people', () => {
        const guests = personLabel({ name: 'Guests', count: 100 });
        const celebrant = personLabel({ name: 'Celebrant', realName: 'Alex' });
        assert.equal(guests.label, 'Guests × 100');
        assert.equal(guests.named, false);
        assert.equal(celebrant.label, 'Alex · Celebrant');
        assert.equal(peopleSummary([
            { label: celebrant.label, named: true, count: null },
            { label: guests.label, named: false, count: 100 },
        ]), 'Alex · Celebrant · Guests × 100');
        assert.equal(peopleSummary([
            { label: guests.label, named: false, count: 100 },
        ]).includes('119'), false);
    });

    it('counts cameras on the activity and keeps a custom moment separate', () => {
        const activity = coverageSummary(['camera-1', 'audio-1', 'audio-2']);
        const speeches = coverageSummary(['audio-1', 'audio-2']);
        const firstKiss = momentCoverage({ coverageMode: 'CUSTOM', customSlots: ['camera-2'] }, ['camera-1', 'audio-1', 'audio-2']);
        assert.equal(activity.cameras, 1);
        assert.equal(activity.audio, 2);
        assert.equal(speeches.cameras, 0);
        assert.equal(speeches.missingCamera, true);
        assert.equal(firstKiss.mode, 'CUSTOM');
        assert.deepEqual(firstKiss.slots, ['camera-2']);
        assert.equal(firstKiss.cameras, 1);
    });

    it('does not describe an unknown date as a booked day', () => {
        const copy = dateStatusCopy('unknown');
        assert.match(copy.heading, /not confirmed/i);
        assert.equal(/\d{1,2}\s+\w+\s+\d{4}/.test(copy.detail), false);
        assert.match(copy.detail, /not checked/i);
        assert.match(dateStatusCopy('template').detail, /catalogue/i);
    });

    it('keeps a recreated section with its earlier activities', () => {
        const [day] = buildPlanDays({
            days: [{ id: 1, name: 'Event day' }],
            sections: [{ id: 9, name: 'Reception', order_index: 99 }],
            activities: [
                { id: 1, name: 'Ceremony', package_event_day_id: 1, order_index: 0, start_time: '12:00', duration_minutes: 60, coverage_slots: ['camera-1'] },
                { id: 2, name: 'Drinks', package_event_day_id: 1, order_index: 2, section_id: 9, start_time: '14:00', duration_minutes: 60, coverage_slots: [] },
                { id: 3, name: 'Breakfast', package_event_day_id: 1, order_index: 3, section_id: 9, start_time: '15:00', duration_minutes: 90, coverage_slots: [] },
                { id: 4, name: 'Send-off', package_event_day_id: 1, order_index: 5, start_time: '21:00', duration_minutes: 30, coverage_slots: [] },
            ],
        });
        assert.deepEqual(railRows(day).map((row) => row.label), ['Ceremony', 'Reception', 'Drinks', 'Breakfast', 'Send-off']);
    });

    it('shows an activity’s own equipment and not the rest of the day', () => {
        const [day] = buildPlanDays({
            days: [{ id: 1, name: 'Event day' }],
            activities: [
                {
                    id: 1,
                    name: 'Ceremony',
                    package_event_day_id: 1,
                    order_index: 0,
                    start_time: '12:00',
                    duration_minutes: 60,
                    coverage_slots: ['camera-1', 'audio-1', 'audio-2'],
                    moments: [{ id: 10, name: 'First Kiss', order_index: 0, coverage_mode: 'CUSTOM', custom_coverage_slots: ['camera-2'] }],
                },
                {
                    id: 2,
                    name: 'Speeches',
                    package_event_day_id: 1,
                    order_index: 1,
                    start_time: '16:00',
                    duration_minutes: 30,
                    coverage_slots: ['audio-1', 'audio-2'],
                },
            ],
        });
        const speeches = day.activities.find((activity) => activity.name === 'Speeches');
        assert.ok(speeches);
        const activityGear = contextItems(day, speeches, 'equipment', 'activity').map((item) => item.label);
        const dayGear = contextItems(day, speeches, 'equipment', 'day').map((item) => item.label);
        assert.deepEqual(activityGear, ['Microphone 1', 'Microphone 2']);
        assert.equal(activityGear.includes('Camera 1'), false);
        assert.equal(dayGear.includes('Camera 1'), true);
        assert.equal(speeches.warnings.some((warning) => /no camera/i.test(warning)), true);
        const ceremony = day.activities[0];
        assert.equal(ceremony.gear.filter((piece) => piece.kind === 'camera').length, 1);
        assert.equal(ceremony.moments[0].coverageMode, 'CUSTOM');
    });

    it('treats a shared time as parallel until the same person or camera is on both', () => {
        const crew = {
            id: 7,
            project_event_day_id: 1,
            job_role: { name: 'videographer', display_name: 'Videographer' },
            activity_assignments: [{ project_activity_id: 1 }, { project_activity_id: 2 }],
        };
        const [day] = buildPlanDays({
            days: [{ id: 1, name: 'Event day' }],
            crew: [crew],
            activities: [
                { id: 1, name: 'Bridal Prep', project_event_day_id: 1, order_index: 0, start_time: '08:00', duration_minutes: 120, coverage_slots: ['camera-1'] },
                { id: 2, name: 'Groom Prep', project_event_day_id: 1, order_index: 1, start_time: '09:00', duration_minutes: 90, coverage_slots: ['camera-1'] },
            ],
        });
        const bridal = day.activities.find((activity) => activity.name === 'Bridal Prep');
        assert.ok(bridal);
        assert.equal(bridal.warnings.some((warning) => warning.startsWith('Overlaps')), false);
        assert.equal(bridal.warnings.some((warning) => /The Videographer slot is also on Groom Prep/.test(warning)), true);
        assert.equal(bridal.warnings.some((warning) => /Camera 1 is also on Groom Prep/.test(warning)), true);

        const [separate] = buildPlanDays({
            days: [{ id: 1, name: 'Event day' }],
            crew: [
                { ...crew, id: 7, activity_assignments: [{ project_activity_id: 1 }] },
                { ...crew, id: 8, activity_assignments: [{ project_activity_id: 2 }] },
            ],
            activities: [
                { id: 1, name: 'Bridal Prep', project_event_day_id: 1, order_index: 0, start_time: '08:00', duration_minutes: 120, coverage_slots: ['camera-1'] },
                { id: 2, name: 'Groom Prep', project_event_day_id: 1, order_index: 1, start_time: '09:00', duration_minutes: 90, coverage_slots: ['camera-2'] },
            ],
        });
        assert.equal(separate.activities[0].warnings.length, 0);
    });

    it('offers day kit without treating it as assigned coverage', () => {
        const [day] = buildPlanDays({
            days: [{ id: 1, name: 'Event day' }],
            dayEquipment: { '1': [{ slot_type: 'CAMERA', track_number: 1, equipment: { item_name: 'A7' } }, { slot_type: 'AUDIO', track_number: 1 }] },
            activities: [
                { id: 1, name: 'Portraits', project_event_day_id: 1, order_index: 0, start_time: '14:00', duration_minutes: 45, coverage_slots: [] },
            ],
        });
        assert.deepEqual(day.kit.map((item) => item.key), ['camera-1', 'audio-1']);
        assert.equal(day.activities[0].coverageSlots.length, 0);
        assert.equal(day.activities[0].warnings.some((warning) => /no camera/i.test(warning)), false);
        assert.equal(day.crew.length, 0);
    });

    it('keeps an unlinked crew role available on the day', () => {
        const [day] = buildPlanDays({
            days: [{ id: 1, name: 'Event day' }],
            crew: [{ id: 4, project_event_day_id: 1, job_role: { display_name: 'Videographer' }, activity_assignments: [] }],
            activities: [{ id: 1, name: 'Ceremony', project_event_day_id: 1, order_index: 0, duration_minutes: 60, coverage_slots: [] }],
        });
        assert.equal(day.crew[0]?.role, 'Videographer');
        assert.equal(day.activities[0].crew.length, 0);
    });

    it('places catalogue activities on the package day rather than the template day', () => {
        const [day] = buildPlanDays({
            days: [{ id: 40, name: 'Wedding day', _joinId: 9 }],
            activities: [{ id: 3, name: 'Ceremony', package_event_day_id: 9, order_index: 0, duration_minutes: 60 }],
            catalogue: true,
        });
        assert.equal(day.id, 9);
        assert.equal(day.activities[0]?.name, 'Ceremony');
    });

    it('names a person conflict and does not treat two empty roles as the same person', () => {
        const [day] = buildPlanDays({
            days: [{ id: 1, name: 'Event day' }],
            crew: [{
                id: 7,
                project_event_day_id: 1,
                crew: { contact: { first_name: 'Andy', last_name: 'Galloway' } },
                job_role: { display_name: 'Videographer' },
                activity_assignments: [{ project_activity_id: 1 }, { project_activity_id: 2 }],
            }],
            activities: [
                { id: 1, name: 'Bridal Prep', project_event_day_id: 1, order_index: 0, start_time: '08:00', duration_minutes: 90, coverage_slots: [] },
                { id: 2, name: 'Groom Prep', project_event_day_id: 1, order_index: 1, start_time: '08:30', duration_minutes: 90, coverage_slots: [] },
            ],
        });
        assert.equal(day.activities[0].warnings.some((warning) => /Andy Galloway \(Videographer\) is also on Groom Prep/.test(warning)), true);
        assert.equal(separateUnnamed().activities[0].warnings.length, 0);
    });

    it('distinguishes omitted coverage from coverage that was never chosen', () => {
        assert.equal(coverageSummary(['none']).label, 'No coverage');
        assert.equal(coverageSummary(['none']).state, 'omitted');
        assert.equal(coverageSummary([]).label, 'Coverage not set');
        assert.equal(coverageSummary(['require-camera', 'require-audio']).state, 'required');
        assert.equal(coverageSummary(['camera-1']).state, 'assigned');
    });

    it('summarises readiness once instead of warning on every row', () => {
        const [day] = buildPlanDays({
            days: [{ id: 1, name: 'Event day' }],
            activities: [
                { id: 1, name: 'Ceremony', project_event_day_id: 1, order_index: 0, duration_minutes: 60, coverage_slots: ['require-camera'] },
                { id: 2, name: 'Dinner', project_event_day_id: 1, order_index: 1, duration_minutes: 60, coverage_slots: ['none'] },
            ],
        });
        const notes = productionReadiness([day]);
        assert.equal(notes.some((note) => /camera or microphone decision/.test(note)), true);
        assert.equal(notes.some((note) => /intentionally left off/.test(note)), true);
        assert.equal(day.activities[0].warnings.length, 0);
    });
});

function separateUnnamed() {
    const [day] = buildPlanDays({
        days: [{ id: 1, name: 'Event day' }],
        crew: [
            { id: 7, project_event_day_id: 1, job_role: { display_name: 'Videographer' }, activity_assignments: [{ project_activity_id: 1 }] },
            { id: 8, project_event_day_id: 1, job_role: { display_name: 'Videographer' }, activity_assignments: [{ project_activity_id: 2 }] },
        ],
        activities: [
            { id: 1, name: 'Bridal Prep', project_event_day_id: 1, order_index: 0, start_time: '08:00', duration_minutes: 90, coverage_slots: [] },
            { id: 2, name: 'Groom Prep', project_event_day_id: 1, order_index: 1, start_time: '08:30', duration_minutes: 90, coverage_slots: [] },
        ],
    });
    return day;
}
