import { $Enums } from '@prisma/client';
import { InquiryCrudService } from './inquiry-crud.service';

describe('InquiryCrudService public account options', () => {
    const dto = {
        first_name: 'Stranger',
        last_name: 'Lead',
        email: 'ada@example.com',
        phone_number: '07000000001',
        status: $Enums.inquiries_status.New,
        wedding_date: '2027-06-12',
        date_state: 'Exact' as const,
        allow_historical_date: false,
    };

    function service(findUnique: jest.Mock) {
        const upsert = jest.fn();
        const create = jest.fn().mockResolvedValue({
            id: 9,
            status: 'New',
            wedding_date: new Date('2027-06-12'),
            notes: null,
            lead_source: null,
            lead_source_details: null,
            contact: {
                first_name: 'Ada',
                last_name: 'Lovelace',
                email: 'ada@example.com',
                phone_number: '07000000001',
            },
        });
        const prisma = {
            contacts: { findUnique, upsert },
            inquiries: { create },
            client_contacts: { findMany: jest.fn(() => { throw new Error('account lookup'); }) },
        };
        return {
            upsert,
            create,
            crud: new InquiryCrudService(
                prisma as never,
                { generateForInquiry: jest.fn().mockResolvedValue(undefined) } as never,
                { handlePackageSelection: jest.fn() } as never,
                {} as never,
            ),
        };
    }

    it('reuses a same-brand contact without renaming it or attaching an account', async () => {
        const { crud, upsert, create } = service(jest.fn().mockResolvedValue({ id: 55, brand_id: 1 }));
        const result = await crud.create(dto, 1, { attachAccount: false, reuseContact: true });

        expect(upsert).not.toHaveBeenCalled();
        expect(create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ contact_id: 55 }),
        }));
        expect(JSON.stringify(result)).not.toMatch(/Pass|Moonrise|account/i);
    });

    it('does not include account names when a contact belongs to another brand', async () => {
        const { crud } = service(jest.fn().mockResolvedValue({ id: 9, brand_id: 2 }));
        await expect(crud.create(dto, 1, { attachAccount: false, reuseContact: true })).rejects.toMatchObject({
            response: { code: 'ACCOUNT_BRAND_MISMATCH' },
        });
    });
});
