import { allocatePercentAmounts, formatCurrency, roundMoney } from '@projectflo/shared';

export type AgreedMilestone = {
  label: string;
  amount: number;
  dueDate?: Date | string | null;
};

export type PackagePaymentRule = {
  label: string;
  amountType: string;
  amountValue: number;
  triggerType: string;
  triggerDays?: number | null;
};

export type AgreedPaymentCopy = {
  scheduleName: string;
  scheduleSummary: string;
  depositAmount: string;
  finalBalanceTiming: string;
  instalmentCount: string;
};

/**
 * Contract and proposal copy for a booking.
 * Resolved milestones win over the live package template, so a later edit
 * to the template does not rewrite a booking that already has amounts.
 */
export const PAST_DUE_RESOLUTION = 'Agree a due date before signing.';

export function agreedPaymentCopy(input: {
  currency?: string | null;
  scheduleName?: string | null;
  total?: number | null;
  milestones?: AgreedMilestone[];
  rules?: PackagePaymentRule[];
  /** The day the contract is being prepared. A stored due date before this day is not rewritten. */
  bookingDate?: Date | string | null;
}): AgreedPaymentCopy {
  const milestones = input.milestones ?? [];
  const rules = input.rules ?? [];
  const currency = input.currency ?? null;

  if (milestones.length > 0) {
    const last = milestones[milestones.length - 1];
    return {
      scheduleName: input.scheduleName ?? '',
      scheduleSummary: milestones
        .map((milestone) => {
          const due = milestoneDuePhrase(milestone.dueDate, input.bookingDate);
          return `${milestone.label}: ${formatCurrency(milestone.amount, currency)}${due ? ` ${due}` : ''}`;
        })
        .join('\n'),
      depositAmount: formatCurrency(milestones[0].amount, currency),
      finalBalanceTiming: finalBalanceTiming(last.dueDate, input.bookingDate),
      instalmentCount: String(milestones.length),
    };
  }

  const allocated = allocatedRuleAmounts(rules, input.total ?? null);
  const first = rules[0];
  const lastBeforeEvent = [...rules].reverse().find((rule) => rule.triggerType === 'BEFORE_EVENT');

  return {
    scheduleName: input.scheduleName ?? '',
    scheduleSummary: rules
      .map((rule, index) => `${rule.label}: ${ruleAmountLabel(rule, allocated[index], currency, input.total)} ${triggerLabel(rule)}`.trim())
      .join('; '),
    depositAmount: first ? ruleAmountLabel(first, allocated[0], currency, input.total) : '',
    finalBalanceTiming: lastBeforeEvent?.triggerDays != null
      ? `${lastBeforeEvent.triggerDays} days before the event`
      : '',
    instalmentCount: String(rules.length),
  };
}

/** Package selection copies the package default onto an unsigned inquiry. A signed booking keeps its copy. */
export function packagePaymentSelection(input: {
  signed: boolean;
  packageTemplateId: number | null;
  currentTemplateId: number | null;
}): { nextTemplateId: number | null; applyToDraft: boolean } {
  if (input.signed || input.packageTemplateId == null) {
    return { nextTemplateId: input.currentTemplateId, applyToDraft: false };
  }
  return {
    nextTemplateId: input.packageTemplateId,
    applyToDraft: input.packageTemplateId !== input.currentTemplateId,
  };
}

export function allocatedRuleAmounts(rules: PackagePaymentRule[], total: number | null): number[] {
  if (total == null || rules.length === 0) return rules.map(() => 0);
  const percentOnly = rules.every((rule) => rule.amountType === 'PERCENT');
  if (percentOnly) {
    return allocatePercentAmounts(total, rules.map((rule) => Number(rule.amountValue)));
  }
  return rules.map((rule) =>
    rule.amountType === 'PERCENT'
      ? roundMoney((Number(rule.amountValue) / 100) * total)
      : roundMoney(Number(rule.amountValue)),
  );
}

function ruleAmountLabel(
  rule: PackagePaymentRule,
  allocated: number | undefined,
  currency: string | null,
  total: number | null | undefined,
): string {
  if (rule.amountType === 'PERCENT') {
    if (total == null) return `${Number(rule.amountValue)}%`;
    return formatCurrency(allocated ?? 0, currency);
  }
  return formatCurrency(Number(rule.amountValue), currency);
}

function triggerLabel(rule: PackagePaymentRule): string {
  if (rule.triggerType === 'AFTER_BOOKING') return 'on booking';
  if (rule.triggerType === 'BEFORE_EVENT') return `${rule.triggerDays ?? 0} days before the event`;
  if (rule.triggerType === 'AFTER_EVENT') return `${rule.triggerDays ?? 0} days after the event`;
  return '';
}

function finalBalanceTiming(dueDate: Date | string | null | undefined, bookingDate: Date | string | null | undefined): string {
  const phrase = milestoneDuePhrase(dueDate, bookingDate);
  if (!phrase) return '';
  if (phrase.includes(PAST_DUE_RESOLUTION)) {
    return `once a due date has been agreed. It ${phrase.replace(/\.$/, '')}`;
  }
  return phrase.replace(/^due /, 'on ');
}

function utcDay(value: Date): number {
  return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
}

function milestoneDuePhrase(dueDate: Date | string | null | undefined, bookingDate: Date | string | null | undefined): string {
  const due = formatDueDate(dueDate);
  if (!due) return '';
  const dueDay = dueDate ? new Date(dueDate) : null;
  const bookingDay = bookingDate ? new Date(bookingDate) : null;
  if (
    dueDay && bookingDay
    && !Number.isNaN(dueDay.getTime())
    && !Number.isNaN(bookingDay.getTime())
    && utcDay(dueDay) < utcDay(bookingDay)
  ) {
    return `was calculated for ${due}, which is already past. ${PAST_DUE_RESOLUTION}`;
  }
  return `due ${due}`;
}

/** A studio-chosen due date for an unsigned booking. Same calendar day is allowed. A signed booking is left alone. */
export function resolveAgreedDueDate(input: {
  signed: boolean;
  dueDate: string;
  today: string;
}): { dueDate: string } {
  if (input.signed) {
    throw new Error('Signed contracts keep their payment dates.');
  }
  const due = input.dueDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    throw new Error('Choose a due date.');
  }
  if (due < input.today) {
    throw new Error('Choose a due date that is not already past.');
  }
  return { dueDate: due };
}

function formatDueDate(value: Date | string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}
