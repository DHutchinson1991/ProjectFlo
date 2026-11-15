/**
 * Inquiry workspace navigation and the few facts the shell is allowed to summarise.
 * Editing stays in the workspace that owns each record.
 */

export type InquiryTabId = 'overview' | 'discovery' | 'event-plan' | 'content' | 'booking';
export type CommercialStep = 'package' | 'quote' | 'proposal' | 'agreement';

const TAB_ALIASES: Record<string, InquiryTabId> = {
    inquiry: 'overview',
    overview: 'overview',
    dashboard: 'overview',
    discovery: 'discovery',
    proposal: 'booking',
    commercial: 'booking',
    booking: 'booking',
    schedule: 'event-plan',
    'event-plan': 'event-plan',
    content: 'content',
    films: 'content',
};

export function parseInquiryTab(value: string | null | undefined): InquiryTabId {
    if (!value) return 'overview';
    return TAB_ALIASES[value] ?? 'overview';
}

export function parseCommercialStep(value: string | null | undefined): CommercialStep {
    if (value === 'scope' || value === 'package') return 'package';
    if (value === 'quote' || value === 'proposal' || value === 'agreement') return value;
    return 'package';
}

export interface WorkspaceTarget {
    tab: InquiryTabId;
    step?: CommercialStep;
}

/** Section anchors used by tasks and older links. */
export const SECTION_TO_WORKSPACE: Record<string, WorkspaceTarget> = {
    'inquiry-wizard-section': { tab: 'overview' },
    'inquiry-section': { tab: 'overview' },
    'qualify-respond-section': { tab: 'overview' },
    'qualify-section': { tab: 'overview' },

    'discovery-section': { tab: 'discovery' },
    'discovery-questionnaire-section': { tab: 'discovery' },
    'calls-section': { tab: 'discovery' },

    'availability-section': { tab: 'event-plan' },
    'subjects-section': { tab: 'event-plan' },
    'schedule-section': { tab: 'event-plan' },
    'venues-section': { tab: 'event-plan' },
    'films-section': { tab: 'content' },
    'content-section': { tab: 'content' },

    'package-scope-section': { tab: 'booking', step: 'package' },
    'estimates-section': { tab: 'booking', step: 'package' },
    'quotes-section': { tab: 'booking', step: 'quote' },
    'payment-terms-section': { tab: 'booking', step: 'quote' },
    'proposal-section': { tab: 'booking', step: 'proposal' },
    'proposals-section': { tab: 'booking', step: 'proposal' },
    'proposal-review-section': { tab: 'booking', step: 'proposal' },
    'contracts-section': { tab: 'booking', step: 'agreement' },
    'approval-section': { tab: 'booking', step: 'agreement' },
    'invoices-section': { tab: 'booking', step: 'agreement' },
    'booking-section': { tab: 'booking', step: 'agreement' },
};

export function workspaceForSection(sectionId: string): WorkspaceTarget | null {
    return SECTION_TO_WORKSPACE[sectionId] ?? null;
}

export function navigateToSection(
    sectionId: string,
    setActiveTab: (tab: InquiryTabId) => void,
    setCommercialStep?: (step: CommercialStep) => void,
) {
    const target = workspaceForSection(sectionId);
    if (target) {
        setActiveTab(target.tab);
        if (target.step && setCommercialStep) setCommercialStep(target.step);
    }

    const tryScroll = () => {
        const el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    requestAnimationFrame(() => {
        requestAnimationFrame(tryScroll);
    });
}

export interface CommercialDocument {
    status?: string | null;
    is_primary?: boolean | null;
    total_amount?: number | string | null;
    total_with_tax?: number | string | null;
    currency?: string | null;
    quote_number?: string | null;
    title?: string | null;
}

export interface CommercialHeadline {
    label: 'Working quote' | 'Estimate' | 'Package guide';
    amount: number | null;
    currency: string;
    detail: string;
}

function money(value: number | string | null | undefined): number | null {
    if (value == null || value === '') return null;
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : null;
}

/** Accepted quote, otherwise the primary quote. Other drafts do not count. */
export function readWorkingQuote<T extends CommercialDocument>(quotes: T[] | null | undefined): T | null {
    const list = quotes ?? [];
    return list.find((quote) => quote.status === 'Accepted')
        ?? list.find((quote) => quote.is_primary && quote.status !== 'Declined')
        ?? null;
}

export function readCommercialHeadline(input: {
    quotes?: CommercialDocument[] | null;
    estimates?: CommercialDocument[] | null;
    packageSelected: boolean;
    packageCurrency?: string | null;
    fallbackCurrency: string;
}): CommercialHeadline {
    const working = readWorkingQuote(input.quotes);
    if (working) {
        const amount = money(working.total_with_tax) ?? money(working.total_amount);
        const name = working.title || working.quote_number || 'Quote';
        return {
            label: 'Working quote',
            amount,
            currency: working.currency || input.fallbackCurrency,
            detail: name,
        };
    }

    const estimates = input.estimates ?? [];
    const estimate = estimates.find((item) => item.is_primary) ?? estimates[0] ?? null;
    if (estimate) {
        return {
            label: 'Estimate',
            amount: money(estimate.total_with_tax) ?? money(estimate.total_amount),
            currency: estimate.currency || input.fallbackCurrency,
            detail: 'No working quote yet',
        };
    }

    return {
        label: 'Package guide',
        amount: null,
        currency: input.packageCurrency || input.fallbackCurrency,
        detail: input.packageSelected ? 'Package selected' : 'No package yet',
    };
}

export interface BookingStage {
    label: string;
    detail: string;
}

export function readBookingStage(input: {
    projectId?: number | null;
    status?: string | null;
    packageSelected: boolean;
    hasEstimate: boolean;
    hasWorkingQuote: boolean;
    proposalSent: boolean;
    proposalAccepted: boolean;
    contractSigned: boolean;
}): BookingStage {
    if (input.projectId || input.status === 'Booked') {
        return { label: 'Booked', detail: 'The project holds the live production plan.' };
    }
    if (input.contractSigned) return { label: 'Contract signed', detail: 'Ready to open as a project.' };
    if (input.proposalAccepted) return { label: 'Proposal accepted', detail: 'The contract is the next commercial document.' };
    if (input.proposalSent) return { label: 'Proposal sent', detail: 'Waiting for the customer to accept.' };
    if (input.hasWorkingQuote) return { label: 'Quote prepared', detail: 'The working quote is the price under discussion.' };
    if (input.hasEstimate) return { label: 'Estimate ready', detail: 'Turn the estimate into a working quote before sending a proposal.' };
    if (input.packageSelected) return { label: 'Package selected', detail: 'Scope the package, then build an estimate.' };
    return { label: 'New inquiry', detail: 'Learn the customer before pricing the work.' };
}

export interface InquiryNextAction {
    title: string;
    detail: string;
    tab: InquiryTabId;
    step?: CommercialStep;
    href?: string;
}

export function readInquiryNextAction(input: {
    projectId?: number | null;
    dateIsExact: boolean;
    venueNeedsAttention: boolean;
    discoveryComplete: boolean;
    packageSelected: boolean;
    hasEstimate: boolean;
    hasWorkingQuote: boolean;
    proposalSent: boolean;
    proposalAccepted: boolean;
    contractSigned: boolean;
}): InquiryNextAction {
    if (input.projectId) {
        return {
            title: 'Open booked project',
            detail: 'Production planning now lives on the project.',
            tab: 'overview',
            href: `/projects/${input.projectId}`,
        };
    }
    if (input.contractSigned) {
        return {
            title: 'Open the agreement',
            detail: 'The contract is signed. Convert when you are ready to book the project.',
            tab: 'booking',
            step: 'agreement',
        };
    }
    if (input.proposalAccepted) {
        return {
            title: 'Review contract',
            detail: 'The proposal is accepted. The contract is next.',
            tab: 'booking',
            step: 'agreement',
        };
    }
    if (input.proposalSent) {
        return {
            title: 'Proposal is with the customer',
            detail: 'Acceptance stays on the proposal. Nothing else should change the working price.',
            tab: 'booking',
            step: 'proposal',
        };
    }
    if (!input.dateIsExact) {
        return {
            title: 'Confirm event date',
            detail: 'The customer date is not confirmed. A planning day must not be treated as the wedding.',
            tab: 'overview',
        };
    }
    if (input.venueNeedsAttention) {
        return {
            title: 'Review venue',
            detail: 'Ceremony or reception still needs a confirmation.',
            tab: 'event-plan',
        };
    }
    if (!input.discoveryComplete) {
        return {
            title: 'Complete discovery',
            detail: 'A call is optional. Record what you already know, then mark discovery complete.',
            tab: 'discovery',
        };
    }
    if (!input.packageSelected) {
        return {
            title: 'Choose a package',
            detail: 'Scope starts with the package you are discussing.',
            tab: 'booking',
            step: 'package',
        };
    }
    if (!input.hasEstimate) {
        return {
            title: 'Build the estimate',
            detail: 'The estimate is the customer price before a quote exists.',
            tab: 'booking',
            step: 'package',
        };
    }
    if (!input.hasWorkingQuote) {
        return {
            title: 'Prepare quote',
            detail: 'Make one quote the working price. Other drafts stay in the list.',
            tab: 'booking',
            step: 'quote',
        };
    }
    return {
        title: 'Send proposal',
        detail: 'The proposal is generated from the working quote.',
        tab: 'booking',
        step: 'proposal',
    };
}

export interface InquiryGap {
    label: string;
    tab: InquiryTabId;
    step?: CommercialStep;
}

/**
 * Missing facts that block a clear booking. Draft saving is not blocked by this list.
 * An explicit unknown date or an unmatched venue is recorded, not treated as absent.
 */
export function readInquiryGaps(input: {
    hasCustomer: boolean;
    dateState: 'exact' | 'unknown' | 'approximate' | 'missing';
    ceremonyKnown: boolean;
    receptionKnown: boolean;
    discoveryComplete: boolean;
    packageSelected: boolean;
    hasWorkingQuote: boolean;
    proposalAccepted: boolean;
    contractSigned: boolean;
    projectId?: number | null;
}): InquiryGap[] {
    if (input.projectId) return [];
    const gaps: InquiryGap[] = [];
    if (!input.hasCustomer) gaps.push({ label: 'Customer name', tab: 'overview' });
    if (input.dateState === 'missing') gaps.push({ label: 'Event date, or an explicit unknown date', tab: 'overview' });
    if (!input.ceremonyKnown) gaps.push({ label: 'Ceremony venue, area, or unknown', tab: 'event-plan' });
    if (!input.receptionKnown) gaps.push({ label: 'Reception venue, or whether it is the same place', tab: 'event-plan' });
    if (!input.discoveryComplete) gaps.push({ label: 'Discovery answers', tab: 'discovery' });
    if (!input.packageSelected) gaps.push({ label: 'Package', tab: 'booking', step: 'package' });
    if (!input.hasWorkingQuote) gaps.push({ label: 'Working quote', tab: 'booking', step: 'quote' });
    if (!input.proposalAccepted) gaps.push({ label: 'Accepted proposal', tab: 'booking', step: 'proposal' });
    if (!input.contractSigned) gaps.push({ label: 'Signed contract', tab: 'booking', step: 'agreement' });
    return gaps;
}
