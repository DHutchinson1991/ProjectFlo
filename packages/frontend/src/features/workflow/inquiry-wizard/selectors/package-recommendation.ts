export interface OfferPackage {
    id: number;
    name: string;
    /** Declared package price. Null or 0 means the price is not known. */
    price: number | null;
}

export type RecommendationOutcome = 'strong_match' | 'available' | 'bespoke';

export interface PackageRecommendation {
    outcome: RecommendationOutcome;
    headline: string;
    explanation: string;
    /** Set only for a strong match. Never written as the customer's selection. */
    recommendedId: number | null;
    packages: Array<{
        id: number;
        name: string;
        price: number | null;
        /** null when no budget was given or the price is unknown. */
        withinBudget: boolean | null;
        note: string;
    }>;
}

/** Upper bound of a budget label. An open-ended label such as "£15,000+" has no ceiling. */
export function budgetCeiling(label: string | null | undefined): number | null {
    if (!label || !label.trim()) return null;
    if (label.includes('+')) return null;
    const nums = label.match(/[\d,]+/g)?.map((part) => Number(part.replace(/,/g, '')))
        .filter((value) => Number.isFinite(value)) ?? [];
    if (nums.length < 2) return null;
    return nums[nums.length - 1];
}

function knownPrice(price: number | null): number | null {
    if (price == null || !Number.isFinite(price) || price <= 0) return null;
    return price;
}

/**
 * Rank only packages already limited to this brand, active, and this occasion.
 * Budget can separate one package that fits from others that cost more.
 * Catalogue tier and guest counts are not used: a tier name is not a requirement,
 * and a single typical guest count is not a suitability range.
 */
export function recommendPackages(input: {
    packages: OfferPackage[];
    budgetLabel?: string | null;
    formatPrice: (amount: number) => string;
}): PackageRecommendation {
    const ceiling = budgetCeiling(input.budgetLabel);
    const hasBudget = Boolean(input.budgetLabel && input.budgetLabel.trim());
    const annotated = input.packages.map((pkg) => {
        const price = knownPrice(pkg.price);
        const withinBudget = ceiling == null || price == null ? null : price <= ceiling;
        let note = '';
        if (withinBudget === true && price != null) note = `${input.formatPrice(price)} is inside the range you gave.`;
        if (withinBudget === false && price != null && ceiling != null) {
            note = `${input.formatPrice(price)} is above the range you gave, which stops at ${input.formatPrice(ceiling)}.`;
        }
        if (price == null && hasBudget) note = 'No declared price, so your range cannot be applied.';
        return { id: pkg.id, name: pkg.name, price, withinBudget, note };
    });

    const ordered = [...annotated].sort((a, b) => {
        const rank = (item: typeof a) => (item.withinBudget === false ? 1 : 0);
        return rank(a) - rank(b);
    });

    if (annotated.length === 0) {
        return {
            outcome: 'bespoke',
            headline: "We'll shape this with you",
            explanation: "There isn't a ready-made package for this occasion. You can describe what you want, and nothing is priced until you agree it.",
            recommendedId: null,
            packages: [],
        };
    }

    const priced = annotated.filter((pkg) => pkg.price != null);
    const within = priced.filter((pkg) => pkg.withinBudget === true);
    const above = priced.filter((pkg) => pkg.withinBudget === false);
    const everyPricedIsAbove = ceiling != null && priced.length > 0 && above.length === priced.length;

    if (everyPricedIsAbove) {
        const names = above.map((pkg) => `${pkg.name} is ${input.formatPrice(pkg.price as number)}, above that range`).join('. ');
        const unpriced = annotated.some((pkg) => pkg.price == null)
            ? ' A package without a declared price is listed and is not compared.'
            : '';
        return {
            outcome: 'bespoke',
            headline: 'Above the range you gave',
            explanation: `${names}. You can still choose one, or design a package with us. Nothing has been selected for you.${unpriced}`,
            recommendedId: null,
            packages: ordered,
        };
    }

    const everyPackagePriced = annotated.every((pkg) => pkg.price != null);
    if (everyPackagePriced && ceiling != null && within.length === 1 && above.length >= 1) {
        const match = within[0];
        const others = above.map((pkg) => `${pkg.name} is ${input.formatPrice(pkg.price as number)}, above that range`).join('. ');
        return {
            outcome: 'strong_match',
            headline: `${match.name} fits your range`,
            explanation: `${match.name} is ${input.formatPrice(match.price as number)}, inside the range you gave. ${others}.`,
            recommendedId: match.id,
            packages: ordered,
        };
    }

    if (annotated.length === 1) {
        const only = annotated[0];
        const priceText = only.price != null ? ` at ${input.formatPrice(only.price)}` : '';
        const budgetGap = hasBudget && only.price == null
            ? ' It has no declared price, so your range cannot be applied.'
            : '';
        return {
            outcome: 'available',
            headline: 'The package we offer',
            explanation: `${only.name}${priceText} is the package for this occasion, not a pick from several.${hasBudget && only.withinBudget === true ? ' The price is inside the range you gave.' : ''}${budgetGap}`,
            recommendedId: null,
            packages: ordered,
        };
    }

    if (hasBudget && ceiling != null && annotated.some((pkg) => pkg.price == null)) {
        return {
            outcome: 'available',
            headline: 'Packages we offer',
            explanation: 'A package without a declared price cannot be placed inside or above your range, so none is marked as the best.',
            recommendedId: null,
            packages: ordered,
        };
    }

    return {
        outcome: 'available',
        headline: 'Packages we offer',
        explanation: hasBudget
            ? 'More than one package fits the range you gave, so none is marked as the best. Higher prices stay visible.'
            : 'These are the packages for this occasion. A budget shows which prices sit inside a range. None has been picked for you.',
        recommendedId: null,
        packages: ordered,
    };
}
