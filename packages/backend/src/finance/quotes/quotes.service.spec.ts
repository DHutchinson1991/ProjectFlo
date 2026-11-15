import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { QuotesService } from './quotes.service';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { InquiryTasksService } from '../../workflow/tasks/inquiry/services/inquiry-tasks.service';
import { Decimal } from '@prisma/client/runtime/library';

/* ---- helpers ---- */
const buildPrisma = () => ({
    $transaction: jest.fn((fn) => fn(buildPrismaTx())),
    quotes: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
    },
});

const buildPrismaTx = () => ({
    quotes: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
    },
    quote_items: {
        createMany: jest.fn(),
        deleteMany: jest.fn(),
        create: jest.fn(),
    },
    quote_payment_milestones: {
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        deleteMany: jest.fn(),
    },
    inquiries: {
        findUnique: jest.fn().mockResolvedValue({
            contact: { brand: { currency: 'GBP' } },
        }),
    },
});

const mockInquiryTasks = () => ({
    autoCompleteByName: jest.fn(),
});

const sampleQuote = (overrides: Record<string, any> = {}) => ({
    id: 1,
    inquiry_id: 10,
    quote_number: 'Q-A2B3',
    title: 'Gold',
    status: 'Draft',
    issue_date: new Date('2025-01-01'),
    expiry_date: new Date('2025-02-01'),
    total_amount: new Decimal('2000.00'),
    tax_rate: new Decimal('20.00'),
    deposit_required: new Decimal('500.00'),
    is_primary: true,
    consultation_notes: null,
    version: 1,
    currency: 'GBP',
    created_at: new Date(),
    updated_at: new Date(),
    items: [
        { id: 1, quote_id: 1, description: 'Filming', category: 'Production', quantity: new Decimal('10'), unit: 'Hours', unit_price: new Decimal('100.00') },
        { id: 2, quote_id: 1, description: 'Editing', category: 'Post', quantity: new Decimal('10'), unit: 'Hours', unit_price: new Decimal('100.00') },
    ],
    ...overrides,
});

describe('QuotesService', () => {
    let service: QuotesService;
    let prisma: ReturnType<typeof buildPrisma>;

    beforeEach(async () => {
        prisma = buildPrisma();
        const module: TestingModule = await Test.createTestingModule({
            providers: [
                QuotesService,
                { provide: PrismaService, useValue: prisma },
                { provide: InquiryTasksService, useValue: mockInquiryTasks() },
            ],
        }).compile();
        service = module.get<QuotesService>(QuotesService);
    });

    describe('findAll', () => {
        it('converts Decimal fields and computes total_with_tax', async () => {
            prisma.quotes.findMany.mockResolvedValue([sampleQuote()]);

            const results = await service.findAll(10);

            expect(results).toHaveLength(1);
            const q = results[0];
            expect(typeof q.total_amount).toBe('number');
            expect(q.total_amount).toBe(2000);
            expect(q.total_with_tax).toBe(2400); // 2000 + 2000 * 0.20
            expect(typeof q.items[0].quantity).toBe('number');
            expect(typeof q.items[0].unit_price).toBe('number');
        });

        it('returns total_with_tax equal to total_amount when no tax', async () => {
            prisma.quotes.findMany.mockResolvedValue([
                sampleQuote({ tax_rate: null }),
            ]);
            const results = await service.findAll(10);
            expect(results[0].total_with_tax).toBe(2000);
        });
    });

    describe('findOne', () => {
        it('throws NotFoundException for missing quote', async () => {
            prisma.quotes.findFirst.mockResolvedValue(null);
            await expect(service.findOne(10, 999)).rejects.toThrow(NotFoundException);
        });

        it('computes total_with_tax for a single quote', async () => {
            prisma.quotes.findFirst.mockResolvedValue(sampleQuote());
            const q = await service.findOne(10, 1);
            expect(q.total_with_tax).toBe(2400);
        });
    });

    describe('create', () => {
        it('marks the first quote on an inquiry as primary', async () => {
            const tx = buildPrismaTx();
            tx.quotes.count.mockResolvedValue(0);
            tx.quotes.create.mockImplementation(async ({ data }) => ({ id: 5, ...data }));
            prisma.$transaction.mockImplementation((fn: (client: typeof tx) => Promise<unknown>) => fn(tx));

            await service.create(10, {
                quote_number: 'QUO-1',
                title: 'Quote from Pass 2 Wedding Package',
                issue_date: '2026-11-09',
                expiry_date: '2026-12-09',
                is_primary: false,
                items: [{ description: 'Pass 2 Wedding Package', quantity: 1, unit_price: 1151.97 }],
            });

            expect(tx.quotes.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({ is_primary: true }),
            }));
        });
    });

    describe('createFromEstimate', () => {
        it('skips when a quote already exists', async () => {
            prisma.quotes.findFirst.mockResolvedValue({ id: 9 });
            const created = await service.createFromEstimate(10);
            expect(created).toBeNull();
        });

        it('copies primary estimate lines into a new primary quote with matching totals', async () => {
            prisma.quotes.findFirst.mockResolvedValue(null);
            (prisma as any).estimates = {
                findFirst: jest.fn().mockResolvedValue({
                    id: 265,
                    title: 'Wedding Package',
                    tax_rate: new Decimal('0'),
                    deposit_required: new Decimal('1429.25'),
                    payment_method: 'Bank Transfer',
                    installments: 2,
                    notes: null,
                    schedule_template_id: null,
                    total_amount: new Decimal('2858.50'),
                    items: [
                        { description: 'Equipment', category: 'Equipment', quantity: new Decimal('1'), unit: 'Qty', unit_price: new Decimal('12'), service_date: null, start_time: null, end_time: null },
                        { description: 'Tasks', category: 'Tasks', quantity: new Decimal('1'), unit: 'Qty', unit_price: new Decimal('1046.50'), service_date: null, start_time: null, end_time: null },
                        { description: 'Wedding film', category: 'Wedding film', quantity: new Decimal('1'), unit: 'Qty', unit_price: new Decimal('1800'), service_date: null, start_time: null, end_time: null },
                    ],
                    payment_milestones: [
                        { id: 1, label: 'Deposit', amount: new Decimal('1429.25'), due_date: null, status: 'Pending', notes: null, order_index: 0 },
                        { id: 2, label: 'Balance', amount: new Decimal('1429.25'), due_date: null, status: 'Pending', notes: null, order_index: 1 },
                    ],
                }),
            };

            const createSpy = jest.spyOn(service, 'create').mockResolvedValue({
                id: 501,
                inquiry_id: 10,
                total_amount: 2858.5,
                is_primary: true,
                items: [
                    { description: 'Equipment', quantity: 1, unit_price: 12 },
                    { description: 'Tasks', quantity: 1, unit_price: 1046.5 },
                    { description: 'Wedding film', quantity: 1, unit_price: 1800 },
                ],
            } as any);

            const quote = await service.createFromEstimate(10);

            expect(createSpy).toHaveBeenCalledWith(10, expect.objectContaining({
                is_primary: true,
                deposit_required: 1429.25,
                items: expect.arrayContaining([
                    expect.objectContaining({ description: 'Equipment', unit_price: 12 }),
                    expect.objectContaining({ description: 'Wedding film', unit_price: 1800 }),
                ]),
            }));
            const lineTotal = (createSpy.mock.calls[0][1].items || [])
                .reduce((sum: number, item: { quantity: number; unit_price: number }) => sum + (item.quantity * item.unit_price), 0);
            expect(lineTotal).toBe(2858.5);
            expect(quote?.total_amount).toBe(2858.5);
            createSpy.mockRestore();
        });
    });

    describe('total_with_tax precision', () => {
        it('rounds to 2 decimal places', async () => {
            prisma.quotes.findMany.mockResolvedValue([
                sampleQuote({ total_amount: new Decimal('33.33'), tax_rate: new Decimal('7.00') }),
            ]);
            const results = await service.findAll(10);
            expect(results[0].total_with_tax).toBe(35.66);
        });
    });
});
