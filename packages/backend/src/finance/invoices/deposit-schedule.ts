import { allocatePercentAmounts } from '@projectflo/shared';
import { roundMoney } from '../shared/pricing.utils';
import { prorateToTarget } from './prorate-to-target';

export interface DepositInvoiceRef {
  id: number;
  status: string;
  dueDate: Date;
  orderIndex: number | null;
}

export function utcNoon(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(), 12, 0, 0));
}

export function addUtcDays(value: Date, days: number): Date {
  const next = new Date(value.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/** Deposit is due on the booking day. */
export function depositDueDate(bookingDate: Date): Date {
  return utcNoon(bookingDate);
}

/** Balance is due this many days before the wedding. */
export function balanceDueDate(eventDate: Date, daysBefore = 30): Date {
  return addUtcDays(utcNoon(eventDate), -daysBefore);
}

export function formatUtcDay(value: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(value);
}

export interface ScheduleRuleShare {
  amountType: string;
  amountValue: number;
  triggerType: string;
  triggerDays: number | null;
  orderIndex: number;
}

export interface MilestoneShare {
  orderIndex: number;
  amount: number;
  dueDate: Date;
  label: string;
}

export interface PlannedMilestoneShare {
  amount: number;
  subtotal: number;
  dueDate: Date;
  label: string;
}

/** Due date for one payment-schedule rule, never earlier than the booking day. */
export function dueDateForScheduleRule(
  triggerType: string,
  triggerDays: number | null,
  bookingDate: Date,
  eventDate: Date,
): Date {
  const days = triggerDays ?? 0;
  const booking = depositDueDate(bookingDate);
  let due = booking;
  switch (triggerType) {
    case 'AFTER_BOOKING':
      due = addUtcDays(booking, days);
      break;
    case 'BEFORE_EVENT':
      due = balanceDueDate(eventDate, days);
      break;
    case 'AFTER_EVENT':
      due = addUtcDays(utcNoon(eventDate), days);
      break;
    default:
      due = booking;
  }
  return due.getTime() < booking.getTime() ? booking : due;
}

/**
 * Amounts and due dates for every unpaid milestone.
 * Percent rules that line up with the milestones set both. Otherwise the
 * stored amounts keep their share of the quote and the stored due dates stay.
 */
export function planMilestoneRepair(input: {
  quoteTotal: number;
  quoteSubtotal: number;
  milestones: MilestoneShare[];
  rules: ScheduleRuleShare[];
  bookingDate: Date;
  eventDate: Date;
}): PlannedMilestoneShare[] {
  const milestones = [...input.milestones].sort((a, b) => a.orderIndex - b.orderIndex);
  const rules = [...input.rules].sort((a, b) => a.orderIndex - b.orderIndex);
  const percentRules = rules.length === milestones.length
    && rules.length > 0
    && rules.every((rule) => rule.amountType === 'PERCENT');

  if (percentRules) {
    const percents = rules.map((rule) => rule.amountValue);
    const totals = allocatePercentAmounts(input.quoteTotal, percents);
    const subtotals = allocatePercentAmounts(input.quoteSubtotal, percents);
    return milestones.map((milestone, index) => ({
      amount: totals[index],
      subtotal: subtotals[index],
      dueDate: dueDateForScheduleRule(
        rules[index].triggerType,
        rules[index].triggerDays,
        input.bookingDate,
        input.eventDate,
      ),
      label: milestone.label,
    }));
  }

  const weights = milestones.map((milestone) => Number(milestone.amount));
  const weightSum = weights.reduce((sum, amount) => sum + amount, 0);
  const shares = weightSum > 0
    ? weights.map((amount) => amount / weightSum)
    : milestones.map(() => (milestones.length > 0 ? 1 / milestones.length : 0));
  const totals = prorateToTarget(shares.map((share) => input.quoteTotal * share), roundMoney(input.quoteTotal));
  const subtotals = prorateToTarget(shares.map((share) => input.quoteSubtotal * share), roundMoney(input.quoteSubtotal));
  return milestones.map((milestone, index) => ({
    amount: totals[index] ?? 0,
    subtotal: subtotals[index] ?? 0,
    dueDate: milestone.dueDate,
    label: milestone.label,
  }));
}

/** Two amounts that add up to the total, with any leftover penny on the first. */
export function splitInvoiceTotals(total: number): [number, number] {
  const target = roundMoney(total);
  const [first, second] = prorateToTarget([target / 2, target / 2], target);
  return [first, second];
}

/**
 * The deposit invoice is the lowest milestone order, otherwise the earliest due date.
 */
export function pickDepositInvoice<T extends DepositInvoiceRef>(invoices: T[]): T | null {
  if (invoices.length === 0) return null;
  const ranked = invoices.filter((invoice) => invoice.orderIndex != null);
  const pool = ranked.length > 0 ? ranked : invoices;
  return pool.reduce((best, invoice) => {
    if (
      invoice.orderIndex != null
      && best.orderIndex != null
      && invoice.orderIndex !== best.orderIndex
    ) {
      return invoice.orderIndex < best.orderIndex ? invoice : best;
    }
    return invoice.dueDate.getTime() < best.dueDate.getTime() ? invoice : best;
  });
}

export function describeDepositPosition(invoices: DepositInvoiceRef[]) {
  const live = invoices.filter((invoice) => invoice.status !== 'Cancelled' && invoice.status !== 'Voided');
  const deposit = pickDepositInvoice(live);
  const rest = deposit ? live.filter((invoice) => invoice.id !== deposit.id) : [];
  const unpaidBalance = rest.filter((invoice) => invoice.status !== 'Paid');
  const earliestUnpaid = unpaidBalance.reduce<DepositInvoiceRef | null>((earliest, invoice) => {
    if (!earliest || invoice.dueDate.getTime() < earliest.dueDate.getTime()) return invoice;
    return earliest;
  }, null);

  return {
    hasInvoices: live.length > 0,
    depositPaid: deposit?.status === 'Paid',
    hasBalance: rest.length > 0,
    balanceOutstanding: unpaidBalance.length > 0,
    balanceDueDate: (earliestUnpaid ?? rest[0])?.dueDate ?? null,
  };
}

export function invoiceCategoryLines(
  items: Array<{ category: string | null; quantity: number; unit_price: number }>,
  quoteSubtotal: number,
  invoiceSubtotal: number,
  fallbackLabel: string,
): Array<{ description: string; category: string | null; quantity: number; unit_price: number }> {
  const catTotals: Record<string, number> = {};
  for (const item of items) {
    const cat = item.category || 'Services';
    catTotals[cat] = (catTotals[cat] ?? 0) + Number(item.quantity) * Number(item.unit_price);
  }
  const categories = Object.entries(catTotals);
  if (categories.length === 0 || quoteSubtotal <= 0) {
    return [{ description: fallbackLabel, category: null, quantity: 1, unit_price: invoiceSubtotal }];
  }
  const proportion = invoiceSubtotal / quoteSubtotal;
  const unitPrices = prorateToTarget(
    categories.map(([, total]) => total * proportion),
    invoiceSubtotal,
  );
  return categories.map(([category], index) => ({
    description: category,
    category,
    quantity: 1,
    unit_price: unitPrices[index],
  }));
}
