import type { PaymentScheduleTemplate } from "@/features/finance/payment-schedules/types";
import type { ServicePackage } from "@/features/catalog/packages/types/service-package.types";
import type { NACtx } from '../types';
import { packagePaymentTemplateId } from '../selectors/payment-preference';

type EnrichedPackage = ServicePackage & {
    _tax?: { rate: number; amount: number; totalWithTax: number } | null;
    _totalCost?: number;
};

export const MILESTONE_COLORS = ["#a78bfa", "#60a5fa", "#34d399", "#f59e0b", "#f87171", "#818cf8", "#2dd4bf"];

export function timingLabel(rule: PaymentScheduleTemplate["rules"][number]): string {
    switch (rule.trigger_type) {
        case "AFTER_BOOKING":
            return rule.trigger_days && rule.trigger_days > 0
                ? `${rule.trigger_days} days after booking`
                : "on booking";
        case "BEFORE_EVENT":
            return rule.trigger_days && rule.trigger_days > 0
                ? `${rule.trigger_days} days before the event`
                : "on the event date";
        case "AFTER_EVENT":
            return rule.trigger_days && rule.trigger_days > 0
                ? `${rule.trigger_days} days after the event`
                : "after the event";
        default:
            return "";
    }
}

export function rulePercent(rule: PaymentScheduleTemplate["rules"][number]): number {
    return rule.amount_type === "PERCENT" ? Number(rule.amount_value) : 0;
}

/**
 * The selected package's own payment plan is the only schedule filled in
 * automatically. A brand default is not applied, and Decide later stays empty.
 */
export function resolveDefaultTemplateId(
    ctx: NACtx,
    templates: PaymentScheduleTemplate[],
): number | null {
    const selectedPkgId = ctx.responses.selected_package;
    const pkg = ctx.filteredPackages.find((p) => String(p.id) === String(selectedPkgId));
    return packagePaymentTemplateId({
        packagePath: ctx.responses.package_path,
        selectedPackage: selectedPkgId,
        packageDefaultId: pkg?.contents?.default_payment_schedule_template_id,
        activeTemplateIds: templates.map((template) => template.id),
    });
}

/**
 * When the selected package names its own active plan, only that plan is offered.
 * Bespoke / decide-later / build (or a package without a plan) keep the full brand list.
 */
export function visiblePaymentTemplates(
    ctx: NACtx,
    templates: PaymentScheduleTemplate[],
): PaymentScheduleTemplate[] {
    const packagePlanId = resolveDefaultTemplateId(ctx, templates);
    if (packagePlanId == null) return templates;
    const packagePlan = templates.find((template) => template.id === packagePlanId);
    return packagePlan ? [packagePlan] : templates;
}

export function resolveTotal(ctx: NACtx): number | null {
    if (ctx.responses.package_path === 'build') {
        const builderTotal = ctx.priceEstimate?.summary?.subtotal;
        if (builderTotal && builderTotal > 0) return builderTotal;
        return null;
    }

    if (ctx.responses.package_path !== 'pick' || ctx.responses.selected_package === 'none') return null;

    const selectedPkgId = ctx.responses.selected_package;
    if (selectedPkgId) {
        const pkg = ctx.filteredPackages.find((p) => String(p.id) === String(selectedPkgId));
        if (pkg) {
            const epkg = pkg as EnrichedPackage;
            const price = Number(epkg._totalCost ?? 0);
            if (price > 0) return price;
        }
    }

    return null;
}
