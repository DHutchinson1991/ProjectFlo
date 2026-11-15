import { $Enums } from '@prisma/client';
import { InquiryWizardLinkService } from './inquiry-wizard-link.service';
import { CreateInquiryWizardSubmissionDto } from '../dto/create-inquiry-wizard-submission.dto';

function buildService() {
    const created = jest.fn().mockResolvedValue({ id: 101 });
    const update = jest.fn().mockResolvedValue({});
    const findUnique = jest.fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ id: 55 });
    const prefillLocationSlots = jest.fn().mockResolvedValue(undefined);
    const prefillSubjectNames = jest.fn().mockResolvedValue(undefined);

    const service = new InquiryWizardLinkService(
        { inquiries: { update }, contacts: { findUnique } } as never,
        { create: created } as never,
        {} as never,
        {} as never,
        { prefillLocationSlots, prefillSubjectNames } as never,
    );

    return { service, created, prefillLocationSlots, prefillSubjectNames };
}

function payload(overrides: Partial<CreateInquiryWizardSubmissionDto> & { responses: Record<string, unknown> }): CreateInquiryWizardSubmissionDto {
    return {
        template_id: 1,
        create_inquiry: true,
        ...overrides,
    };
}

describe('InquiryWizardLinkService.createNewInquiry', () => {
    it('creates a New wedding inquiry with package, guests, venue answers, and payment plan', async () => {
        const { service, created, prefillLocationSlots } = buildService();
        const responses = {
            event_type: 'wedding',
            wedding_date: '2026-06-14',
            guest_count: '50 – 150',
            contact_first_name: 'Ada',
            contact_last_name: 'Lovelace',
            contact_email: 'ada@example.com',
            contact_phone: '07000000001',
            contact_role: 'Bride',
            partner_first_name: 'Grace',
            partner_last_name: 'Hopper',
            venue_name: 'Buckatree Hall',
            special_requests: 'Golden hour portraits',
            lead_source: 'Instagram',
            payment_schedule_template_id: 7,
        };

        const result = await service.createNewInquiry(payload({
            responses,
            selected_package_id: 12,
            contact: { first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com', phone_number: '07000000001' },
            inquiry: { wedding_date: '2026-06-14', guest_count: '50 – 150', lead_source: 'Instagram', selected_package_id: 12 },
        }), 4);

        expect(result).toEqual({ inquiryId: 101, contactId: 55 });
        expect(created).toHaveBeenCalledWith(expect.objectContaining({
            status: $Enums.inquiries_status.New,
            first_name: 'Ada',
            last_name: 'Lovelace',
            email: 'ada@example.com',
            wedding_date: '2026-06-14',
            guest_count: '50 – 150',
            event_category: 'wedding',
            selected_package_id: 12,
            notes: 'Golden hour portraits',
            lead_source: 'Instagram',
            preferred_payment_schedule_template_id: 7,
        }), 4, undefined);
        expect(prefillLocationSlots).toHaveBeenCalledWith(101, responses, 4);
    });

    it('still creates an inquiry when venue, guests, package, and source are skipped', async () => {
        const { service, created } = buildService();
        await service.createNewInquiry(payload({
            responses: {
                event_type: 'wedding',
                wedding_date: '2026-09-01',
                contact_first_name: 'Ada',
                contact_email: 'ada-skip@example.com',
                package_path: 'pick',
            },
            contact: { first_name: 'Ada', email: 'ada-skip@example.com' },
            inquiry: { wedding_date: '2026-09-01' },
        }), 4);

        const dto = created.mock.calls[0][0];
        expect(dto.status).toBe($Enums.inquiries_status.New);
        expect(dto.event_category).toBe('wedding');
        expect(dto.wedding_date).toBe('2026-09-01');
        expect(dto.guest_count).toBeUndefined();
        expect(dto.selected_package_id).toBeUndefined();
        expect(dto.lead_source).toBe('Inquiry Wizard');
        expect(dto.notes).toBeUndefined();
        expect(created.mock.calls[0][1]).toBe(4);
    });

    it('creates a birthday inquiry for the booker themselves', async () => {
        const { service, created } = buildService();
        await service.createNewInquiry(payload({
            responses: {
                event_type: 'birthday',
                wedding_date: '2026-04-02',
                is_birthday_person: 'yes',
                guest_count: '30 – 80',
            },
            contact: { first_name: 'Sam', last_name: 'Lee', email: 'sam@example.com', phone_number: '07000000002' },
            inquiry: { wedding_date: '2026-04-02', guest_count: '30 – 80' },
        }), 4);

        expect(created).toHaveBeenCalledWith(expect.objectContaining({
            status: $Enums.inquiries_status.New,
            first_name: 'Sam',
            last_name: 'Lee',
            event_category: 'birthday',
            guest_count: '30 – 80',
            wedding_date: '2026-04-02',
        }), 4, undefined);
    });

    it('does not turn a season into a confirmed wedding date', async () => {
        const { service, created } = buildService();
        await service.createNewInquiry(payload({
            responses: {
                event_type: 'birthday',
                date_state: 'approximate',
                wedding_date: '2027-06-01',
                wedding_date_approx: 'Summer 2027',
                contact_first_name: 'Casey',
                contact_email: 'casey@example.com',
            },
            contact: { first_name: 'Casey', email: 'casey@example.com' },
        }), 4);

        expect(created).toHaveBeenCalledWith(expect.objectContaining({
            date_state: 'Approximate',
            wedding_date: undefined,
            event_timeframe: 'Summer 2027',
            allow_historical_date: true,
        }), 4, undefined);
    });

    it('keeps the booker and the birthday person for a booking made for someone else', async () => {
        const { service, created, prefillSubjectNames } = buildService();
        const responses = {
            event_type: 'birthday',
            wedding_date: '2026-08-20',
            is_birthday_person: 'no',
            birthday_person_name: 'Noah Lee',
            birthday_relation: 'Parent',
            venue_name: 'The Assembly Rooms',
        };

        await service.createNewInquiry(payload({
            responses,
            contact: { first_name: 'Pat', last_name: 'Lee', email: 'pat@example.com', phone_number: '07000000003' },
            inquiry: { wedding_date: '2026-08-20' },
        }), 4);

        expect(created).toHaveBeenCalledWith(expect.objectContaining({
            status: $Enums.inquiries_status.New,
            first_name: 'Pat',
            last_name: 'Lee',
            email: 'pat@example.com',
            event_category: 'birthday',
        }), 4, undefined);
        expect(prefillSubjectNames).toHaveBeenCalledWith(101, responses, 'Pat Lee');
        expect(responses.birthday_person_name).toBe('Noah Lee');
        expect(responses.birthday_relation).toBe('Parent');
    });

    it('keeps a returning email off existing accounts and does not rename the contact', async () => {
        const created = jest.fn().mockResolvedValue({ id: 101 });
        const service = new InquiryWizardLinkService(
            {
                inquiries: { update: jest.fn().mockResolvedValue({}) },
                contacts: { findUnique: jest.fn().mockResolvedValue({ id: 55, brand_id: 4 }) },
                client_contacts: { findMany: jest.fn().mockResolvedValue([{ client_id: 232 }, { client_id: 331 }]) },
            } as never,
            { create: created } as never,
            {} as never,
            {} as never,
            { prefillLocationSlots: jest.fn(), prefillSubjectNames: jest.fn() } as never,
        );

        const result = await service.createNewInquiry(payload({
            responses: {
                event_type: 'wedding',
                wedding_date: '2027-06-12',
                contact_first_name: 'Stranger',
                contact_email: 'ada@example.com',
                getting_married: 'yes',
                partner_first_name: 'Grace',
            },
            contact: { first_name: 'Stranger', email: 'ada@example.com' },
        }), 4, 'public');

        expect(created).toHaveBeenCalledWith(expect.anything(), 4, { attachAccount: false, reuseContact: true });
        const saved = created.mock.calls[0][0] as { lead_source_details?: string; first_name?: string };
        expect(saved.lead_source_details).toContain('"getting_married":"yes"');
        expect(saved.lead_source_details).toContain('"partner_first_name":"Grace"');
        expect(saved.first_name).toBe('Stranger');
        expect(result.reviewNote).toBe('Existing contact. Confirm before linking. Account ids: 232, 331.');
        expect(JSON.stringify(result)).not.toMatch(/Ada|Pass|Moonrise/);
    });

    it('records one matching account without attaching it', async () => {
        const created = jest.fn().mockResolvedValue({ id: 102 });
        const service = new InquiryWizardLinkService(
            {
                inquiries: { update: jest.fn().mockResolvedValue({}) },
                contacts: { findUnique: jest.fn().mockResolvedValue({ id: 55, brand_id: 4 }) },
                client_contacts: { findMany: jest.fn().mockResolvedValue([{ client_id: 232 }]) },
            } as never,
            { create: created } as never,
            {} as never,
            {} as never,
            { prefillLocationSlots: jest.fn(), prefillSubjectNames: jest.fn() } as never,
        );

        const result = await service.createNewInquiry(payload({
            responses: { wedding_date: '2027-06-12', contact_email: 'ada@example.com', getting_married: 'no' },
            contact: { first_name: 'Pat', email: 'ada@example.com' },
        }), 4, 'public');

        expect(created).toHaveBeenCalledWith(expect.anything(), 4, { attachAccount: false, reuseContact: true });
        expect(result.reviewNote).toBe('Existing contact. Confirm before linking. Account ids: 232.');
    });

    it('does not create an inquiry when the email belongs to another brand', async () => {
        const created = jest.fn();
        const service = new InquiryWizardLinkService(
            {
                inquiries: { update: jest.fn() },
                contacts: { findUnique: jest.fn().mockResolvedValue({ id: 9, brand_id: 2 }) },
                client_contacts: { findMany: jest.fn() },
            } as never,
            { create: created } as never,
            {} as never,
            {} as never,
            { prefillLocationSlots: jest.fn(), prefillSubjectNames: jest.fn() } as never,
        );

        const result = await service.createNewInquiry(payload({
            responses: { wedding_date: '2027-06-12', contact_email: 'ada@example.com' },
            contact: { first_name: 'Ada', email: 'ada@example.com' },
        }), 4, 'public');

        expect(created).not.toHaveBeenCalled();
        expect(result.inquiryId).toBeUndefined();
        expect(result.reviewNote).toMatch(/outside this brand/);
        expect(result.reviewNote).not.toMatch(/2/);
    });

    it('reuses a studio contact and passes the account the user chose', async () => {
        const created = jest.fn().mockResolvedValue({ id: 103 });
        const service = new InquiryWizardLinkService(
            {
                inquiries: { update: jest.fn().mockResolvedValue({}) },
                contacts: { findUnique: jest.fn().mockResolvedValue({ id: 55, brand_id: 4 }) },
            } as never,
            { create: created } as never,
            {} as never,
            {} as never,
            { prefillLocationSlots: jest.fn(), prefillSubjectNames: jest.fn() } as never,
        );

        await service.createNewInquiry(payload({
            responses: { contact_email: 'ada@example.com', contact_last_name: 'Lovelace' },
            contact: { first_name: 'Pat', email: 'ada@example.com' },
            client_id: 232,
        }), 4, 'studio');

        expect(created).toHaveBeenCalledWith(expect.anything(), 4, { reuseContact: true, clientId: 232 });
        const saved = created.mock.calls[0][0] as { last_name?: string };
        expect(saved.last_name).toBe('Lovelace');
    });
});

describe('InquiryWizardLinkService.linkToExistingInquiry', () => {
    it('clears the creation-day placeholder when the customer does not know the date', async () => {
        const update = jest.fn().mockResolvedValue({});
        const service = new InquiryWizardLinkService(
            {
                inquiries: {
                    findUnique: jest.fn().mockResolvedValue({
                        id: 661,
                        contact_id: 1,
                        wedding_date: new Date('2026-11-15T00:00:00.000Z'),
                        date_state: 'Exact',
                        event_timeframe: null,
                        contact: { id: 1, first_name: 'Rowan', last_name: 'Column', email: 'rowan@example.com', phone_number: '' },
                    }),
                    update,
                },
                contacts: { update: jest.fn() },
            } as never,
            {} as never,
            {} as never,
            { syncReviewInquiryAutoSubtasks: jest.fn().mockResolvedValue(undefined) } as never,
            { prefillLocationSlots: jest.fn().mockResolvedValue(undefined), prefillSubjectNames: jest.fn().mockResolvedValue(undefined) } as never,
        );

        await service.linkToExistingInquiry(payload({
            inquiry_id: 661,
            responses: { date_state: 'unknown', event_type: 'wedding', venue_name: 'Combermere Abbey' },
        }), 1);

        expect(update).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 661 },
            data: expect.objectContaining({
                date_state: 'Unknown',
                wedding_date: null,
            }),
        }));
    });
});
