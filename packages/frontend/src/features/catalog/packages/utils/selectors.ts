// ─── Package Edit Page – Derived Data Selectors ─────────────────────
//
// Pure selector functions that compute derived values from page state.
// Delegates to @projectflo/shared for all pricing math to ensure
// frontend and backend always agree.
// ─────────────────────────────────────────────────────────────────────

import type { TaskAutoGenerationPreview } from '@/features/catalog/task-library/types';
import type { PackageCrewSlotRecord, EquipmentRecord } from '../types';
import {
    computeEquipmentBreakdown,
    computeTaskCostBreakdown,
    computeOfferCrewCost,
    computePackagePricing,
} from '@/shared/utils/pricing';
import type { PricingTaskRow } from '@/shared/utils/pricing';

// ─── Active day resolution ──────────────────────────────────────────

/**
 * Resolve the active event-day ID from the explicit selection or the
 * first available day. Centralises the repeated
 * `scheduleActiveDayId || packageEventDays[0]?.id` pattern.
 */
export function getActiveDayId(
    scheduleActiveDayId: number | null,
    packageEventDays: Array<{ id: number }>,
): number | undefined {
    return scheduleActiveDayId ?? packageEventDays[0]?.id ?? undefined;
}

// ─── Crew cost computation ──────────────────────────────────────────

/**
 * Compute the total crew cost from a list of crew slots and an optional
 * task-auto-generation preview.
 *
 * Delegates to @projectflo/shared `computeCrewCost` which uses
 * `estimated_cost` directly from task rows and adds day-rate crew
 * adjustments. This ensures the frontend matches the backend
 * PricingService exactly.
 */
export function computeCrewCost(
    crewSlots: PackageCrewSlotRecord[],
    taskPreview: TaskAutoGenerationPreview | null,
): number {
    return computeOfferPrice(crewSlots, taskPreview, 0, 0).crewCost;
}

/** Shared pre-tax package price. Tax stays on the returned summary and is not inside subtotal. */
export function computeOfferPrice(
    crewSlots: PackageCrewSlotRecord[],
    taskPreview: TaskAutoGenerationPreview | null,
    deliverablesCost: number,
    taxRate: number,
) {
    const tasks = (taskPreview?.tasks ?? null) as PricingTaskRow[] | null;
    const taskCost = tasks ? computeTaskCostBreakdown(tasks).totalCost : 0;
    const crewCost = computeOfferCrewCost(crewSlots, tasks);
    const equipmentCost = computeEquipmentBreakdown(
        crewSlots as unknown as Parameters<typeof computeEquipmentBreakdown>[0],
    ).dailyCost;
    return computePackagePricing(equipmentCost, crewCost, taxRate, taskCost, deliverablesCost);
}

// ─── Equipment cost computation ─────────────────────────────────────

/**
 * Compute the total equipment cost from crew-slot-linked equipment only.
 *
 * Delegates to @projectflo/shared `computeEquipmentBreakdown` which
 * deduplicates by equipment_id and sums rental_price_per_day.
 * This ensures the frontend matches the backend PricingService exactly.
 */
export function computeEquipmentCost(
    _contents: { day_equipment?: Record<string, Array<{ equipment_id: number }>> } | undefined | null,
    crewSlots: PackageCrewSlotRecord[],
    _allEquipment: EquipmentRecord[],
): number {
    return computeEquipmentBreakdown(crewSlots as unknown as Parameters<typeof computeEquipmentBreakdown>[0]).dailyCost;
}
