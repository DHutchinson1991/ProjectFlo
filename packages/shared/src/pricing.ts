/**
 * @projectflo/shared — Pricing utilities
 *
 * THE single source of truth for all financial arithmetic.
 * Both packages/backend and packages/frontend import from here.
 * Pure functions only — no framework, DB, or runtime dependencies.
 */

import { resolveHourlyRate, resolveDayRate, usesDayRate } from './rates';
import type { RateResolvable } from './rates';

/**
 * A value that can be converted to a number via `Number()`.
 * Accepts primitives and Prisma Decimal (which has `toString()`).
 */
export type Numeric = number | string | { toString(): string } | null;

// ── Core arithmetic ─────────────────────────────────────────────────

/**
 * Round a number to 2 decimal places (cents).
 * Uses banker-friendly Math.round (rounds 0.5 up).
 */
export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Split a total across percentage rules.
 * When the percentages add up to 100, the last amount absorbs rounding
 * so the parts still add up to the total (50/50 of 355.33 is 177.67 + 177.66).
 * Any other percentage total is rounded per rule and left as-is.
 */
export function allocatePercentAmounts(total: number, percents: number[]): number[] {
  const target = roundMoney(Number(total) || 0);
  const amounts = percents.map((pct) => roundMoney((Number(pct) / 100) * target));
  const percentSum = percents.reduce((sum, pct) => sum + Number(pct), 0);
  if (amounts.length === 0 || Math.abs(percentSum - 100) > 0.001) return amounts;
  const previous = roundMoney(amounts.slice(0, -1).reduce((sum, amount) => sum + amount, 0));
  amounts[amounts.length - 1] = roundMoney(target - previous);
  return amounts;
}

/**
 * Compute the total for a single line item: quantity × unit_price, rounded.
 * Accepts number or string (form inputs often arrive as strings).
 */
export function computeLineTotal(
  quantity: number | string,
  unitPrice: number | string,
): number {
  return roundMoney(Number(quantity) * Number(unitPrice));
}

/**
 * Compute the pre-tax subtotal from an array of line items.
 * Each item is individually rounded before summing to avoid floating-point drift.
 */
export function computeItemsTotal(
  items: ReadonlyArray<{ quantity: number | string; unit_price: number | string }>,
): number {
  return items.reduce(
    (sum, item) => sum + computeLineTotal(item.quantity, item.unit_price),
    0,
  );
}

/**
 * Compute tax breakdown from a pre-tax subtotal and a tax rate percentage.
 *
 * @param subtotal - pre-tax amount (sum of line totals)
 * @param taxRate  - tax rate as a percentage (e.g. 20 for 20%)
 * @returns taxRate, taxAmount (rounded), total (rounded)
 */
export function computeTaxBreakdown(
  subtotal: number,
  taxRate: number,
): { taxRate: number; taxAmount: number; total: number } {
  const taxAmount = roundMoney(subtotal * (taxRate / 100));
  return { taxRate, taxAmount, total: roundMoney(subtotal + taxAmount) };
}

// ── Package pricing (equipment + crew/tasks) ────────────────────────

/** Phases excluded from delivery-cost pricing (sales pipeline only). */
const PRICING_EXCLUDED_PHASES = new Set(['Lead', 'Inquiry', 'Booking']);

// ── Equipment breakdown ─────────────────────────────────────────────

/** Minimal equipment shape from a crew-slot relation. */
export interface PricingEquipmentRel {
  equipment_id: number;
  equipment: {
    id?: number;
    item_name: string;
    category: string | null;
    rental_price_per_day: Numeric;
  };
}

/** Crew slot shape needed for equipment cost computation. */
export interface PricingCrewSlotForEquipment {
  equipment: ReadonlyArray<PricingEquipmentRel>;
}

export interface EquipmentBreakdown {
  cameras: number;
  audio: number;
  totalItems: number;
  dailyCost: number;
  items: Array<{ name: string; category: string; dailyRate: number }>;
}

/**
 * Compute equipment breakdown from crew-slot-linked equipment.
 * Deduplicates by equipment_id (shared equipment counted once).
 * Matches the backend PricingService.calculateEquipment() logic exactly.
 */
export function computeEquipmentBreakdown(
  crewSlots: ReadonlyArray<PricingCrewSlotForEquipment>,
): EquipmentBreakdown {
  let cameras = 0;
  let audio = 0;
  let totalCost = 0;
  const seen = new Set<number>();
  const items: EquipmentBreakdown['items'] = [];

  for (const slot of crewSlots) {
    for (const eq of slot.equipment) {
      if (eq.equipment.category === 'CAMERA') cameras++;
      else if (eq.equipment.category === 'AUDIO') audio++;
      if (!seen.has(eq.equipment_id)) {
        seen.add(eq.equipment_id);
        const dailyRate = Number(eq.equipment.rental_price_per_day || 0);
        totalCost += dailyRate;
        items.push({
          name: eq.equipment.item_name,
          category: String(eq.equipment.category),
          dailyRate,
        });
      }
    }
  }
  return {
    cameras,
    audio,
    totalItems: seen.size,
    dailyCost: roundMoney(totalCost),
    items,
  };
}

// ── Task cost aggregation ───────────────────────────────────────────

/** Minimal task row shape for cost aggregation from auto-generation preview. */
export interface PricingTaskRow {
  phase: string;
  total_instances: number;
  total_hours: number;
  estimated_cost: number | null;
  assigned_to_name?: string | null;
  is_on_site?: boolean | null;
}

export interface TaskCostBreakdown {
  totalTasks: number;
  totalHours: number;
  totalCost: number;
  byPhase: Record<string, { taskCount: number; hours: number; cost: number }>;
}

/**
 * Aggregate task costs from auto-generation preview rows.
 * Excludes non-delivery phases (Lead, Inquiry, Booking).
 */
export function computeTaskCostBreakdown(
  tasks: ReadonlyArray<PricingTaskRow>,
): TaskCostBreakdown {
  const production = tasks.filter(
    (t) => !PRICING_EXCLUDED_PHASES.has(t.phase),
  );

  const totalTasks = production.reduce((s, t) => s + t.total_instances, 0);
  const totalHours = production.reduce((s, t) => s + t.total_hours, 0);
  const totalCost = production.reduce(
    (s, t) => s + (t.estimated_cost ?? 0),
    0,
  );

  const byPhase: TaskCostBreakdown['byPhase'] = {};
  for (const t of production) {
    const phase = t.phase;
    if (!byPhase[phase]) {
      byPhase[phase] = { taskCount: 0, hours: 0, cost: 0 };
    }
    byPhase[phase].taskCount += t.total_instances;
    byPhase[phase].hours += t.total_hours;
    byPhase[phase].cost += t.estimated_cost ?? 0;
  }
  // Round phase-level values
  for (const phase of Object.keys(byPhase)) {
    byPhase[phase].hours = roundMoney(byPhase[phase].hours);
    byPhase[phase].cost = roundMoney(byPhase[phase].cost);
  }

  return { totalTasks, totalHours, totalCost, byPhase };
}

// ── Crew cost (from task preview + day-rate adjustment) ─────────────

/** Crew slot shape needed for day-rate cost computation. */
export interface PricingCrewSlotForDayRate extends RateResolvable {
  hours?: Numeric;
  crew_id?: number | null;
}

/**
 * Compute crew cost from a task auto-generation preview.
 *
 * Uses `estimated_cost` directly from tasks (avoids re-multiplying
 * aggregated hours in a consumer and getting rounding drift).
 *
 * Day-rate crew are added separately because the task preview returns
 * `estimated_cost = 0` for them (their brackets carry day_rate, not hourly_rate).
 *
 * When no task preview is available, falls back to crew-slot-level
 * rate × hours computation.
 */
export function computeCrewCost(
  taskTotalCost: number | null,
  crewSlots: ReadonlyArray<PricingCrewSlotForDayRate>,
): number {
  if (taskTotalCost != null) {
    // Add day-rate crew cost separately since task preview returns 0 for them
    const dayRateCost = crewSlots
      .filter((op) => usesDayRate(op))
      .reduce(
        (sum, op) =>
          sum + roundMoney(resolveDayRate(op) * Number(op.hours || 1)),
        0,
      );
    return roundMoney(taskTotalCost + dayRateCost);
  }

  // Fallback: no task preview — compute directly from crew slot rates
  return crewSlots.reduce((sum, op) => {
    if (!op.crew_id && !op.job_role_id) return sum;
    if (usesDayRate(op)) {
      return sum + roundMoney(resolveDayRate(op) * Number(op.hours || 1));
    }
    const rate = resolveHourlyRate(op);
    const hours = Number(op.hours || 0);
    return sum + roundMoney(rate * hours);
  }, 0);
}

// ── Full package pricing summary ────────────────────────────────────

export interface PackagePricingSummary {
  equipmentCost: number;
  crewCost: number;
  taskCost: number;
  deliverablesCost: number;
  subtotal: number;
  tax: { rate: number; amount: number; totalWithTax: number };
}

/**
 * Slot labor that is not already inside delivery-task cost.
 * When the task preview is missing, falls back to slot rates so the
 * package still has a crew line. A person with a positive task cost
 * is not added again. Everyone else is charged from their own bracket:
 * hourly rate times hours, or the day rate when the bracket is day-rate only.
 */
export function computeOfferCrewCost(
  crewSlots: ReadonlyArray<PricingCrewSlotForDayRate>,
  tasks: ReadonlyArray<PricingTaskRow> | null,
): number {
  if (tasks == null) {
    return computeCrewCost(null, crewSlots);
  }

  const pricedPeople = new Set<string>();
  for (const task of tasks) {
    if (PRICING_EXCLUDED_PHASES.has(task.phase)) continue;
    if ((task.estimated_cost ?? 0) <= 0) continue;
    const name = task.assigned_to_name?.trim().toLowerCase();
    if (name) pricedPeople.add(name);
  }

  const slotCost = crewSlots.reduce((sum, slot) => {
    const name = slotPersonName(slot);
    if (name && pricedPeople.has(name.toLowerCase())) return sum;
    if (usesDayRate(slot)) {
      return sum + roundMoney(resolveDayRate(slot) * Number(slot.hours || 1));
    }
    const rate = resolveHourlyRate(slot);
    const hours = Number(slot.hours || 0);
    if (rate <= 0 || hours <= 0) return sum;
    return sum + roundMoney(rate * hours);
  }, 0);
  return roundMoney(slotCost);
}

function slotPersonName(slot: PricingCrewSlotForDayRate): string {
  const contact = (slot.crew as {
    contact?: { first_name?: string | null; last_name?: string | null } | null;
  } | null | undefined)?.contact;
  if (!contact) return '';
  return `${contact.first_name ?? ''} ${contact.last_name ?? ''}`.trim();
}

/**
 * Canonical package price.
 * subtotal = crew + equipment + tasks + deliverables, before tax.
 * Tax is computed from the brand rate and is not written into subtotal.
 */
export function computePackagePricing(
  equipmentDailyCost: number,
  crewCost: number,
  taxRate: number,
  taskCost = 0,
  deliverablesCost = 0,
): PackagePricingSummary {
  const equipment = roundMoney(equipmentDailyCost);
  const crew = roundMoney(crewCost);
  const tasks = roundMoney(taskCost);
  const deliverables = roundMoney(deliverablesCost);
  const subtotal = roundMoney(equipment + crew + tasks + deliverables);
  const tax = computeTaxBreakdown(subtotal, taxRate);
  return {
    equipmentCost: equipment,
    crewCost: crew,
    taskCost: tasks,
    deliverablesCost: deliverables,
    subtotal,
    tax: { rate: tax.taxRate, amount: tax.taxAmount, totalWithTax: tax.total },
  };
}

export interface OfferEstimateLine {
  description: string;
  quantity: number;
  unit_price: number;
}

/**
 * The amount the client is asked to pay first.
 * A payment schedule wins over a stored deposit that no longer matches it.
 */
export function scheduledDeposit(
  depositRequired: number | string | null | undefined,
  milestones: ReadonlyArray<{ amount: number | string }> | null | undefined,
): number | null {
  const first = milestones?.[0];
  const fromSchedule = first == null ? 0 : Number(first.amount);
  if (Number.isFinite(fromSchedule) && fromSchedule > 0) return roundMoney(fromSchedule);
  const stored = depositRequired == null || depositRequired === '' ? 0 : Number(depositRequired);
  if (Number.isFinite(stored) && stored > 0) return roundMoney(stored);
  return null;
}

/** Estimate rows whose unit prices add up to the pre-tax package subtotal. */
export function buildOfferEstimateLines(input: {
  crewCost: number;
  equipmentCost: number;
  taskCost: number;
  deliverables: ReadonlyArray<{ name: string; price: number }>;
  packageName?: string | null;
}): OfferEstimateLine[] {
  const lines: OfferEstimateLine[] = [];
  const push = (description: string, amount: number) => {
    const price = roundMoney(amount);
    if (price <= 0 || !description.trim()) return;
    lines.push({ description: description.trim(), quantity: 1, unit_price: price });
  };
  push('Crew', input.crewCost);
  push('Equipment', input.equipmentCost);
  push('Tasks', input.taskCost);
  for (const row of input.deliverables) {
    push(row.name, Number(row.price) || 0);
  }
  const packageName = input.packageName?.trim();
  if (packageName && lines.length === 1 && lines[0].description === 'Tasks') {
    lines[0] = { ...lines[0], description: packageName };
  }
  return lines;
}
