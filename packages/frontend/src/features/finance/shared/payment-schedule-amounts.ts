import { allocatePercentAmounts, roundMoney } from '@projectflo/shared';

export interface ScheduleAmountRule {
    amount_type?: string | null;
    amount_value?: number | string | null;
}

/**
 * Preview instalments for a template that has not been stored as milestones.
 * Percentage rules that add up to 100 use the shared allocator, so the last
 * instalment absorbs the rounding remainder.
 */
export function previewScheduleAmounts(total: number, rules: ScheduleAmountRule[]): number[] {
    if (rules.length > 0 && rules.every((rule) => rule.amount_type === 'PERCENT')) {
        return allocatePercentAmounts(total, rules.map((rule) => Number(rule.amount_value)));
    }
    return rules.map((rule) => (
        rule.amount_type === 'PERCENT'
            ? roundMoney((Number(rule.amount_value) / 100) * total)
            : Number(rule.amount_value)
    ));
}

export interface StoredPaymentMilestone {
    label: string;
    amount: number | string;
    due_date?: string | null;
    order_index?: number | null;
}

/**
 * A booking that already has milestones shows those amounts.
 * The template split is only a preview before any milestone is stored.
 */
export function bookingPaymentAmounts(
    milestones: StoredPaymentMilestone[] | null | undefined,
    total: number,
    rules: ScheduleAmountRule[],
): { source: 'booking' | 'template'; amounts: number[] } {
    const stored = (milestones ?? [])
        .slice()
        .sort((left, right) => (left.order_index ?? 0) - (right.order_index ?? 0))
        .map((row) => roundMoney(Number(row.amount)))
        .filter((amount) => Number.isFinite(amount));
    if (stored.length > 0) {
        return { source: 'booking', amounts: stored };
    }
    return { source: 'template', amounts: previewScheduleAmounts(total, rules) };
}
