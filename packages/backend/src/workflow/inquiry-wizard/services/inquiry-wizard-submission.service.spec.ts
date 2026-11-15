import { InquiryWizardStage } from '@prisma/client';
import { InquiryWizardSubmissionService } from './inquiry-wizard-submission.service';
import { discoveryCallRequest } from './discovery-call-request';
import { readDiscoveryNextAction } from './discovery-questionnaire-record';
import { readDiscoveryQuestionnaireDisplay } from '../../../../../frontend/src/features/workflow/inquiry-wizard/selectors/discovery-questionnaire-record';

describe('discoveryCallRequest', () => {
    it('ignores a declined call', () => {
        expect(discoveryCallRequest({
            discovery_call_interest: 'no',
            discovery_call_date: '2026-11-10',
            discovery_call_time: '10:00',
        })).toBeNull();
    });

    it('keeps a requested slot', () => {
        expect(discoveryCallRequest({
            discovery_call_interest: 'yes',
            discovery_call_method: 'Video Call',
            discovery_call_date: '2026-11-10',
            discovery_call_time: '10:00',
        })).toEqual({
            date: '2026-11-10',
            time: '10:00',
            method: 'Video Call',
        });
    });
});

describe('InquiryWizardSubmissionService.createSubmission', () => {
    const saved = { id: 4, inquiry_id: 9 };

    function build(responses: Record<string, unknown>) {
        const claimDiscoveryCall = jest.fn().mockResolvedValue({ held: false, reason: 'taken' });
        const service = new InquiryWizardSubmissionService(
            { inquiry_wizard_submissions: { create: jest.fn().mockResolvedValue(saved) } } as never,
            {} as never,
            { getTemplateById: jest.fn().mockResolvedValue({ id: 1, stage: InquiryWizardStage.INTAKE }) } as never,
            { autoCreateDraftEstimate: jest.fn().mockResolvedValue(undefined) } as never,
            { createNewInquiry: jest.fn().mockResolvedValue({ inquiryId: 9, contactId: 3 }) } as never,
            { claimDiscoveryCall } as never,
            { notifyInquiry: jest.fn() } as never,
            { onIntakeSaved: jest.fn().mockResolvedValue(undefined), onDiscoverySaved: jest.fn().mockResolvedValue(undefined) } as never,
        );
        const payload = {
            template_id: 1,
            create_inquiry: true,
            responses,
            contact: { first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com' },
        };
        return { service, claimDiscoveryCall, payload };
    }

    it('does not hold a calendar slot when the couple declined the call', async () => {
        const { service, claimDiscoveryCall, payload } = build({
            discovery_call_interest: 'no',
            discovery_call_date: '2026-11-10',
            discovery_call_time: '10:00',
        });

        const result = await service.createSubmission(payload, 4);

        expect(result).toBe(saved);
        expect(claimDiscoveryCall).not.toHaveBeenCalled();
    });

    it('rejects a taken slot so the inquiry is not left looking booked', async () => {
        const { service, claimDiscoveryCall, payload } = build({
            discovery_call_interest: 'yes',
            discovery_call_method: 'Video Call',
            discovery_call_date: '2026-11-10',
            discovery_call_time: '10:00',
        });

        await expect(service.createSubmission(payload, 4)).rejects.toThrow(
            'That time was just taken. Pick another slot.',
        );
        expect(claimDiscoveryCall).toHaveBeenCalledWith({
            brandId: 4,
            inquiryId: 9,
            date: '2026-11-10',
            time: '10:00',
            method: 'Video Call',
            contactName: 'Ada Lovelace',
        });
    });
});

describe('discovery questionnaire record', () => {
    it('keeps a partial save as a draft until the studio marks it complete', () => {
        expect(readDiscoveryQuestionnaireDisplay(false, null)).toBe('not_started');
        expect(readDiscoveryQuestionnaireDisplay(true, 'draft')).toBe('draft');
        expect(readDiscoveryQuestionnaireDisplay(true, 'submitted')).toBe('draft');
        expect(readDiscoveryQuestionnaireDisplay(true, 'completed')).toBe('completed');
    });

    it('reads the agreed next step and follow-up date without inventing a task', () => {
        const next = readDiscoveryNextAction({
            agreed_next_steps: '["Send proposal","Send samples"]',
            follow_up_date: '2026-11-20',
        });
        expect(next.steps).toEqual(['Send proposal', 'Send samples']);
        expect(next.taskNames).toEqual(['Send Proposal']);
        expect(next.followUpDate).toBe('2026-11-20');
        expect(next.summary).toContain('Send proposal');
    });
});

describe('syncDiscoveryFollowUp', () => {
    function service() {
        const findFirst = jest.fn().mockResolvedValue({ id: 12 });
        const update = jest.fn().mockResolvedValue({});
        const create = jest.fn();
        const autoCompleteByName = jest.fn().mockResolvedValue({ id: 3 });
        const prisma = { inquiry_tasks: { findFirst, update, create } };
        const tasks = { autoCompleteByName };
        const instance = new InquiryWizardSubmissionService(
            prisma as never,
            tasks as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            { onIntakeSaved: jest.fn(), onDiscoverySaved: jest.fn() } as never,
        );
        return { instance, findFirst, update, create, autoCompleteByName };
    }

    it('dates an existing proposal task and does not create or send anything', async () => {
        const { instance, update, create, autoCompleteByName } = service();

        await instance.syncDiscoveryFollowUp(595, {
            agreed_next_steps: ['Send proposal'],
            follow_up_date: '2026-11-20',
        }, 'draft');

        expect(update).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 12 },
            data: { due_date: new Date('2026-11-20T12:00:00.000Z') },
        }));
        expect(create).not.toHaveBeenCalled();
        expect(autoCompleteByName).not.toHaveBeenCalled();
    });

    it('completes the existing discovery task only when the questionnaire is marked complete', async () => {
        const { instance, autoCompleteByName, create } = service();

        await instance.syncDiscoveryFollowUp(595, {
            agreed_next_steps: ['Follow-up call'],
            follow_up_date: '2026-11-20',
        }, 'completed');

        expect(autoCompleteByName).toHaveBeenCalledWith(595, 'Discovery Call');
        expect(create).not.toHaveBeenCalled();
    });
});
