import { InquiryWizardStage } from '@prisma/client';
import { InquiryWizardSubmissionService } from './inquiry-wizard-submission.service';
import { discoveryCallRequest } from './discovery-call-request';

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
