import {
    discoveryScheduleTaskShouldComplete,
    readDiscoveryCallPreference,
    readDiscoveryCallWorkflowState,
    readDiscoveryOutcome,
} from '../../../../../packages/frontend/src/features/workflow/inquiries/mappers/discovery-call-state';

describe('discovery call workflow state', () => {
    it('keeps a declined call as declined and never treats it as scheduled', () => {
        expect(readDiscoveryCallPreference({ discovery_call_interest: 'no' })).toBe('declined');
        expect(readDiscoveryCallWorkflowState({
            responses: { discovery_call_interest: 'no' },
            hasMeetingScheduled: false,
        })).toBe('declined_unscheduled');
        expect(discoveryScheduleTaskShouldComplete({
            hasMeetingScheduled: false,
            preference: 'declined',
        })).toBe(false);
    });

    it('keeps a requested call unscheduled until a calendar event exists', () => {
        expect(readDiscoveryCallPreference({ discovery_call_interest: 'yes' })).toBe('requested');
        expect(readDiscoveryCallWorkflowState({
            responses: {
                discovery_call_interest: 'yes',
                discovery_call_date: '2026-11-20',
                discovery_call_time: '10:00',
            },
            hasMeetingScheduled: false,
        })).toBe('client_slot_pending');
        expect(readDiscoveryCallWorkflowState({
            responses: { discovery_call_interest: 'yes' },
            hasMeetingScheduled: false,
        })).toBe('requested_unscheduled');
        expect(discoveryScheduleTaskShouldComplete({
            hasMeetingScheduled: false,
            preference: 'requested',
        })).toBe(false);
    });

    it('marks the schedule task complete only when a meeting is booked', () => {
        expect(readDiscoveryCallWorkflowState({
            responses: { discovery_call_interest: 'no' },
            hasMeetingScheduled: true,
        })).toBe('scheduled');
        expect(discoveryScheduleTaskShouldComplete({
            hasMeetingScheduled: true,
            preference: 'declined',
        })).toBe(true);
    });

    it('treats a missing preference as unspecified, not declined', () => {
        expect(readDiscoveryCallPreference({})).toBe('unspecified');
        expect(readDiscoveryCallWorkflowState({
            responses: {},
            hasMeetingScheduled: false,
        })).toBe('unspecified_unscheduled');
    });

    it('treats a booked call as completed only after a real outcome is recorded', () => {
        expect(readDiscoveryOutcome('  ')).toBeNull();
        expect(readDiscoveryOutcome('Proceed to estimate')).toBe('Proceed to estimate');
        expect(readDiscoveryCallWorkflowState({
            responses: { discovery_call_interest: 'yes' },
            hasMeetingScheduled: true,
            isConfirmed: true,
            outcomeNotes: '   ',
        })).toBe('confirmed');
        expect(readDiscoveryCallWorkflowState({
            responses: { discovery_call_interest: 'yes' },
            hasMeetingScheduled: true,
            isConfirmed: false,
            outcomeNotes: 'Couple wants the feature film.',
        })).toBe('completed');
    });

    it('does not turn a decline into a completed discovery', () => {
        expect(readDiscoveryCallWorkflowState({
            responses: { discovery_call_interest: 'no' },
            hasMeetingScheduled: false,
            outcomeNotes: 'They said no.',
        })).toBe('declined_unscheduled');
        expect(discoveryScheduleTaskShouldComplete({
            hasMeetingScheduled: false,
            preference: 'declined',
        })).toBe(false);
    });

    it('treats an explicit studio skip with a reason as completed', () => {
        const workflowStatus = {
            discovery_skip_reason: 'Couple already scoped the package by email',
            discovery_skipped_at: '2026-12-03T16:00:00.000Z',
        };
        expect(readDiscoveryCallWorkflowState({
            responses: { discovery_call_interest: 'no' },
            hasMeetingScheduled: false,
            workflowStatus,
        })).toBe('skipped');
        expect(discoveryScheduleTaskShouldComplete({
            hasMeetingScheduled: false,
            preference: 'declined',
            workflowStatus,
        })).toBe(true);
    });
});
