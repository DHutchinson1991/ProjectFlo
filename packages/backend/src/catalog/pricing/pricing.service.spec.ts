import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { PricingService } from './pricing.service';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { TaskLibraryService } from '../../workflow/task-library/task-library.service';

/* ---- helpers ---- */
const mockPrisma = () => ({
  service_packages: {
    findFirst: jest.fn(),
    findUnique: jest.fn().mockResolvedValue({ deliverables_seeded: true }),
    update: jest.fn(),
  },
  packageDeliverable: {
    count: jest.fn().mockResolvedValue(0),
    findMany: jest.fn().mockResolvedValue([]),
    createMany: jest.fn(),
  },
  packageFilm: { findMany: jest.fn().mockResolvedValue([]) },
  job_roles: { findFirst: jest.fn() },
  brands: { findUnique: jest.fn() },
  $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn({
    service_packages: {
      findUnique: jest.fn().mockResolvedValue({ deliverables_seeded: true }),
      update: jest.fn(),
    },
    packageDeliverable: {
      count: jest.fn().mockResolvedValue(0),
      createMany: jest.fn(),
    },
    packageFilm: { findMany: jest.fn().mockResolvedValue([]) },
  })),
});

const mockTaskLib = () => ({
  previewAutoGeneration: jest.fn(),
  previewAutoGenerationForSystem: jest.fn(),
});

/** Build a minimal crew slot fixture */
function makeCrewSlot(overrides: Record<string, any> = {}) {
  return {
    label: 'Lead',
    hours: 8,
    job_role_id: 1,
    crew_id: 1,
    crew: {
      id: 1,
      job_role_assignments: [],
    },
    equipment: [],
    ...overrides,
  };
}

describe('PricingService', () => {
  let service: PricingService;
  let prisma: ReturnType<typeof mockPrisma>;
  let taskLib: ReturnType<typeof mockTaskLib>;

  beforeEach(async () => {
    prisma = mockPrisma();
    taskLib = mockTaskLib();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PricingService,
        { provide: PrismaService, useValue: prisma },
        { provide: TaskLibraryService, useValue: taskLib },
      ],
    }).compile();

    service = module.get<PricingService>(PricingService);
  });

  /* ----- Package not found ----- */
  it('throws NotFoundException when package does not exist', async () => {
    prisma.service_packages.findFirst.mockResolvedValue(null);
    await expect(service.estimatePackagePrice(999, 1, 1)).rejects.toThrow(NotFoundException);
  });

  /* ----- Equipment deduplication ----- */
  it('deduplicates equipment by equipment_id', async () => {
    const sharedEquipment = {
      equipment_id: 10,
      equipment: { id: 10, item_name: 'Sony A7IV', category: 'CAMERA', rental_price_per_day: 50 },
    };
    prisma.service_packages.findFirst.mockResolvedValue({
      id: 1,
      name: 'Gold',
      package_crew_slots: [
        makeCrewSlot({ equipment: [sharedEquipment, sharedEquipment] }),
        makeCrewSlot({ equipment: [sharedEquipment] }),
      ],
    });
    prisma.job_roles.findFirst.mockResolvedValue(null);
    prisma.brands.findUnique.mockResolvedValue({ currency: 'GBP' });
    taskLib.previewAutoGenerationForSystem.mockResolvedValue({
      tasks: [],
      summary: { total_generated_tasks: 0, total_estimated_hours: 0, total_estimated_cost: 0 },
      byPhase: {},
    });

    const result = await service.estimatePackagePrice(1, 1, 1);
    expect(result.equipment.dailyCost).toBe(50); // counted once
    expect(result.equipment.totalItems).toBe(1);
    expect(result.currency).toBe('GBP');
  });

  /* ----- Task cost error surfaces as warning ----- */
  it('surfaces task preview errors as warnings', async () => {
    prisma.service_packages.findFirst.mockResolvedValue({
      id: 1,
      name: 'Test',
      package_crew_slots: [],
    });
    prisma.job_roles.findFirst.mockResolvedValue(null);
    prisma.brands.findUnique.mockResolvedValue({ currency: 'USD' });
    taskLib.previewAutoGenerationForSystem.mockRejectedValue(new Error('No task library'));

    const result = await service.estimatePackagePrice(1, 1, 1);
    expect(result.warnings).toContain('Task cost unavailable: No task library');
    expect(result.tasks.totalCost).toBe(0);
  });

  /* ----- Summary arithmetic ----- */
  it('sums equipment + crew + tasks in summary', async () => {
    const op = makeCrewSlot({
      hours: 10,
      crew: {
        id: 1,
        job_role_assignments: [],
      },
      equipment: [
        {
          equipment_id: 1,
          equipment: { id: 1, item_name: 'Cam', category: 'CAMERA', rental_price_per_day: 100 },
        },
      ],
    });
    prisma.service_packages.findFirst.mockResolvedValue({
      id: 1,
      name: 'Test',
      package_crew_slots: [op],
    });
    prisma.job_roles.findFirst.mockResolvedValue(null);
    prisma.brands.findUnique.mockResolvedValue({ currency: 'USD' });
    taskLib.previewAutoGenerationForSystem.mockResolvedValue({
      tasks: [{ phase: 'Post', total_instances: 5, total_hours: 10, estimated_cost: 300 }],
      summary: { total_generated_tasks: 5, total_estimated_hours: 10, total_estimated_cost: 300 },
      byPhase: { Post: [{ total_instances: 5, total_hours: 10, estimated_cost: 300 }] },
    });

    prisma.brands.findUnique.mockResolvedValue({ currency: 'USD', default_tax_rate: 20 });
    prisma.packageDeliverable.findMany.mockResolvedValue([{ id: 1, name: 'Highlight film', price: 50 }]);

    const result = await service.estimatePackagePrice(1, 1, 1);
    expect(result.summary.equipmentCost).toBe(100);
    expect(result.summary.crewCost).toBe(0);
    expect(result.summary.taskCost).toBe(300);
    expect(result.summary.deliverablesCost).toBe(50);
    expect(result.summary.subtotal).toBe(450);
    expect(result.tax.amount).toBe(90);
    expect(result.tax.totalWithTax).toBe(540);
    expect(result.summary.subtotal).not.toBe(result.tax.totalWithTax);
  });

  it('does not add a day rate for a person already priced on a task', async () => {
    const op = makeCrewSlot({
      hours: 8,
      job_role_id: 1,
      crew: {
        id: 1,
        contact: { first_name: 'Ada', last_name: 'Lovelace' },
        job_role_assignments: [{
          job_role_id: 1,
          payment_bracket: { hourly_rate: 0, day_rate: 500 },
        }],
      },
    });
    prisma.service_packages.findFirst.mockResolvedValue({
      id: 1,
      name: 'Test',
      package_crew_slots: [op],
    });
    prisma.brands.findUnique.mockResolvedValue({ currency: 'GBP', default_tax_rate: 0 });
    taskLib.previewAutoGenerationForSystem.mockResolvedValue({
      tasks: [{
        phase: 'Production',
        total_instances: 1,
        total_hours: 8,
        estimated_cost: 500,
        assigned_to_name: 'Ada Lovelace',
        is_on_site: true,
      }],
    });

    const result = await service.estimatePackagePrice(1, 1, 1);
    expect(result.summary.crewCost).toBe(0);
    expect(result.summary.taskCost).toBe(500);
    expect(result.summary.subtotal).toBe(500);
  });

});
