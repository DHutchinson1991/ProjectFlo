import { Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_CURRENCY,
  computeEquipmentBreakdown,
  computeTaskCostBreakdown,
  computeOfferCrewCost,
  computePackagePricing,
  countSlotsMissingRate,
  roundMoney,
} from '@projectflo/shared';
import type { PricingTaskRow } from '@projectflo/shared';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { TaskLibraryService } from '../../workflow/task-library/task-library.service';
import { ensurePackageDeliverables } from '../packages/services/package-deliverable-rows';
import { PriceBreakdown } from './types/price-breakdown';

/** Re-export for consumers that imported from here. */
export { PriceBreakdown } from './types/price-breakdown';

/** Slot facts that sit beside the pre-tax total on a couple-facing offer. */
export function offerPackageFields(price: PriceBreakdown) {
  return {
    currency: price.currency,
    _equipmentCounts: { cameras: price.equipment.cameras, audio: price.equipment.audio },
    _crewCount: price.crew.assignedCrewCount,
    _crewHours: price.crew.totalHours,
    _deliverableNames: price.deliverables.items
      .filter((item) => item.price > 0 && item.name.trim().length > 0)
      .map((item) => item.name),
    _missingRateCount: price.missingRateCount,
    _totalCrewCost: price.summary.crewCost,
    _totalEquipmentCost: price.summary.equipmentCost,
    _taskCost: price.summary.taskCost,
    _deliverablesCost: price.summary.deliverablesCost,
    _totalCost: price.summary.subtotal,
    _tax: price.tax,
  };
}

export const EMPTY_OFFER_FIELDS = {
  _equipmentCounts: { cameras: 0, audio: 0 },
  _crewCount: 0,
  _crewHours: 0,
  _deliverableNames: [] as string[],
  _missingRateCount: 0,
  _totalCrewCost: 0,
  _totalEquipmentCost: 0,
  _taskCost: 0,
  _deliverablesCost: 0,
  _totalCost: 0,
  _tax: null,
};

/** Crew-slot shape common to both template and instance queries. */
interface CrewSlotWithEquipment {
  hours: number | string | { toString(): string } | null;
  job_role_id?: number | null;
  crew_id?: number | null;
  crew?: {
    job_role_assignments?: Array<{
      job_role_id?: number | null;
      is_primary?: boolean;
      payment_bracket?: {
        hourly_rate?: unknown;
        day_rate?: unknown;
      } | null;
    }>;
  } | null;
  equipment: Array<{
    equipment_id: number;
    equipment: {
      id: number;
      item_name: string;
      category: string | null;
      rental_price_per_day: number | string | { toString(): string } | null;
    };
  }>;
}

@Injectable()
export class PricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskLibraryService: TaskLibraryService,
  ) {}

  // ─── Public API ───────────────────────────────────────────────────────

  /** Public and system callers. Brand membership is enforced by the route or the caller. */
  estimatePackagePriceForSystem(packageId: number, brandId: number): Promise<PriceBreakdown> {
    return this.estimatePackagePrice(packageId, brandId, 0);
  }

  async estimatePackagePrice(
    packageId: number,
    brandId: number,
    userId: number,
  ): Promise<PriceBreakdown> {
    const pkg = await this.prisma.service_packages.findFirst({
      where: { id: packageId, brand_id: brandId },
      include: {
        package_crew_slots: {
          include: {
            crew: {
          include: {
            contact: { select: { first_name: true, last_name: true } },
            job_role_assignments: { include: { payment_bracket: true } },
          },
        },
            job_role: true,
            equipment: { include: { equipment: { select: this.equipmentSelect } } },
          },
        },
      },
    });
    if (!pkg) throw new NotFoundException('Package not found');

    return this.buildBreakdown(
      pkg.id,
      pkg.name,
      brandId,
      pkg.package_crew_slots,
      packageId,
      userId,
    );
  }

  async estimateInquiryPrice(
    inquiryId: number,
    brandId: number,
    userId: number,
  ): Promise<PriceBreakdown> {
    const inquiry = await this.prisma.inquiries.findFirst({
      where: { id: inquiryId },
      select: { id: true, selected_package_id: true },
    });
    if (!inquiry) throw new NotFoundException('Inquiry not found');
    if (!inquiry.selected_package_id) throw new NotFoundException('Inquiry has no selected package');

    const pkg = await this.prisma.service_packages.findFirst({
      where: { id: inquiry.selected_package_id, brand_id: brandId },
      select: { id: true, name: true },
    });
    if (!pkg) throw new NotFoundException('Package not found');

    const instanceOps = await this.prisma.projectCrewSlot.findMany({
      where: { inquiry_id: inquiryId },
      include: {
        crew: {
          include: {
            contact: { select: { first_name: true, last_name: true } },
            job_role_assignments: { include: { payment_bracket: true } },
          },
        },
        job_role: true,
        equipment: { include: { equipment: { select: this.equipmentSelect } } },
      },
    });

    return this.buildBreakdown(
      pkg.id,
      pkg.name,
      brandId,
      instanceOps,
      inquiry.selected_package_id,
      userId,
      inquiryId,
    );
  }

  // ─── Shared helpers ──────────────────────────────────────────────────

  private readonly equipmentSelect = {
    id: true as const,
    item_name: true as const,
    category: true as const,
    rental_price_per_day: true as const,
  };

  private async fetchTaskPreview(
    packageId: number,
    brandId: number,
    _userId: number,
    inquiryId?: number,
  ): Promise<{ tasks: PricingTaskRow[]; warnings: string[] }> {
    try {
      const preview = await this.taskLibraryService.previewAutoGenerationForSystem(
        packageId, brandId, inquiryId,
      );
      return { tasks: preview.tasks, warnings: [] };
    } catch (err: unknown) {
      return {
        tasks: [],
        warnings: [`Task cost unavailable: ${err instanceof Error ? err.message : 'unknown error'}`],
      };
    }
  }

  private async buildBreakdown(
    packageId: number,
    packageName: string,
    brandId: number,
    crewSlots: CrewSlotWithEquipment[],
    taskPackageId: number,
    userId: number,
    inquiryId?: number,
  ): Promise<PriceBreakdown> {
    // All computation delegates to @projectflo/shared pure functions
    const equip = computeEquipmentBreakdown(crewSlots);
    const crewHours = crewSlots.reduce((s, slot) => s + Number(slot.hours ?? 0), 0);
    const assignedCrewCount = new Set(
      crewSlots.flatMap((slot) => (slot.crew_id ? [slot.crew_id] : [])),
    ).size;
    const missingRateCount = countSlotsMissingRate(crewSlots);
    const [{ tasks: taskRows, warnings }, deliverableRows, brand] = await Promise.all([
      this.fetchTaskPreview(taskPackageId, brandId, userId, inquiryId),
      ensurePackageDeliverables(this.prisma, packageId),
      this.prisma.brands.findUnique({
        where: { id: brandId },
        select: { currency: true, default_tax_rate: true },
      }),
    ]);
    const taskBreakdown = computeTaskCostBreakdown(taskRows);
    // A person already named on a priced delivery task is left out of this crew line.
    const crewCost = computeOfferCrewCost(
      crewSlots,
      warnings.length > 0 && taskRows.length === 0 ? null : taskRows,
    );
    const deliverablesCost = roundMoney(deliverableRows.reduce((sum, row) => sum + row.price, 0));

    const taxRate = Number(brand?.default_tax_rate ?? 0);
    const pricing = computePackagePricing(
      equip.dailyCost,
      crewCost,
      taxRate,
      taskBreakdown.totalCost,
      deliverablesCost,
    );

    return {
      packageId,
      packageName,
      currency: brand?.currency ?? DEFAULT_CURRENCY,
      equipment: { cameras: equip.cameras, audio: equip.audio, totalItems: equip.totalItems, dailyCost: equip.dailyCost, items: equip.items },
      crew: { crewCount: crewSlots.length, assignedCrewCount, totalHours: crewHours, totalCost: pricing.crewCost, crew: [] },
      missingRateCount,
      tasks: { totalTasks: taskBreakdown.totalTasks, totalHours: taskBreakdown.totalHours, totalCost: pricing.taskCost, byPhase: taskBreakdown.byPhase },
      deliverables: {
        totalCost: pricing.deliverablesCost,
        items: deliverableRows.map((row) => ({ id: row.id, name: row.name, price: row.price })),
      },
      summary: {
        equipmentCost: pricing.equipmentCost,
        crewCost: pricing.crewCost,
        taskCost: pricing.taskCost,
        deliverablesCost: pricing.deliverablesCost,
        subtotal: pricing.subtotal,
      },
      tax: { rate: pricing.tax.rate, amount: pricing.tax.amount, totalWithTax: pricing.tax.totalWithTax },
      warnings,
    };
  }
}