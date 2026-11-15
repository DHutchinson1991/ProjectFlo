import type { AnyRecord } from '../types';
import { recommendPackages, type PackageRecommendation } from './package-recommendation';

export interface OfferPackageRef {
    id: number;
    name?: string;
    brand_id?: number | null;
    is_active?: boolean | null;
    category?: string | null;
    event_category?: string | null;
    offer_order?: number | null;
}

/** Same occasion match the package step already used. Brand and active state are applied first. */
export function packageMatchesOccasion(pkg: OfferPackageRef, eventType: string): boolean {
    const eventName = eventType.trim().toLowerCase();
    if (!eventName) return true;
    const category = (pkg.category || pkg.event_category || '').toLowerCase();
    if (!category) return false;
    return category === eventName || category.includes(eventName) || eventName.includes(category);
}

export function filterOfferedPackages<T extends OfferPackageRef>(
    packages: T[],
    input: { brandId?: number | null; eventType: string },
): T[] {
    return packages
        .filter((pkg) => pkg.is_active !== false)
        .filter((pkg) => input.brandId == null || pkg.brand_id == null || pkg.brand_id === input.brandId)
        .filter((pkg) => packageMatchesOccasion(pkg, input.eventType))
        .slice()
        .sort((a, b) => (a.offer_order ?? 0) - (b.offer_order ?? 0) || a.id - b.id);
}

/** A missing or zero catalogue total is not a price. */
export function offerPrice(raw: unknown): number | null {
    const price = Number(raw);
    if (!Number.isFinite(price) || price <= 0) return null;
    return price;
}

function isCatalogueId(value: unknown): value is string {
    return typeof value === 'string' && /^\d+$/.test(value);
}

/**
 * Keep the customer's other answers. Drop a catalogue package when the occasion
 * changes or they leave Browse Our Packages, so a stale id cannot be submitted.
 * A payment plan that belonged to that package is cleared with it.
 */
export function applyWizardAnswer(prev: AnyRecord, key: string, value: unknown): AnyRecord {
    const next: AnyRecord = { ...prev, [key]: value };
    const eventChanged = key === 'event_type'
        && String(value || '').toLowerCase() !== String(prev.event_type || '').toLowerCase();
    const leftPickPath = key === 'package_path' && value !== 'pick';
    const packageChoiceChanged = key === 'selected_package' && value !== prev.selected_package;
    if (eventChanged) {
        delete next.selected_package;
        delete next.payment_schedule_template_id;
    }
    if (leftPickPath && isCatalogueId(next.selected_package)) {
        delete next.selected_package;
    }
    if (leftPickPath || packageChoiceChanged) {
        delete next.payment_schedule_template_id;
    }
    return next;
}

export function inquiryNotesFromResponses(responses: AnyRecord): string | undefined {
    const parts: string[] = [];
    if (responses.package_path === 'assist') {
        const brief = String(responses.bespoke_brief || '').trim();
        if (brief) parts.push(brief);
    }
    const special = String(responses.special_requests || '').trim();
    if (special && !parts.includes(special)) parts.push(special);
    return parts.length ? parts.join('\n\n') : undefined;
}

/**
 * Store the comparison beside the customer's choice. recommendedId is never
 * written as the selected package.
 */
export function buildPackageSubmission(input: {
    responses: AnyRecord;
    offered: Array<{ id: number; name: string; price: number | null }>;
    formatPrice: (amount: number) => string;
}): {
    recommendation: PackageRecommendation;
    selectedPackageId: number | null;
    responses: AnyRecord;
    notes: string | undefined;
} {
    const recommendation = recommendPackages({
        packages: input.offered,
        budgetLabel: typeof input.responses.budget_range === 'string' ? input.responses.budget_range : null,
        formatPrice: input.formatPrice,
    });
    const offeredIds = new Set(input.offered.map((pkg) => pkg.id));
    let selectedPackageId: number | null = null;
    let selectedPackageResponse: unknown = input.responses.selected_package;

    if (input.responses.package_path === 'pick') {
        if (input.responses.selected_package === 'none') {
            selectedPackageResponse = 'none';
        } else if (isCatalogueId(input.responses.selected_package) && offeredIds.has(Number(input.responses.selected_package))) {
            selectedPackageId = Number(input.responses.selected_package);
            selectedPackageResponse = String(selectedPackageId);
        } else if (isCatalogueId(input.responses.selected_package)) {
            selectedPackageResponse = undefined;
        }
    } else if (isCatalogueId(selectedPackageResponse)) {
        selectedPackageResponse = undefined;
    }

    return {
        recommendation,
        selectedPackageId,
        notes: inquiryNotesFromResponses(input.responses),
        responses: {
            ...input.responses,
            package_recommendation: recommendation,
            selected_package: selectedPackageResponse,
        },
    };
}
