export type PublicEmailMatch =
    | { kind: 'new' }
    | { kind: 'hold' }
    | { kind: 'review'; accountIds: number[] };

/** Decide what a public inquiry may do with an email. Never include names or brand labels. */
export function classifyPublicEmail(input: {
    existingBrandId?: number | null;
    submittingBrandId: number;
    accountIds: number[];
} | null): PublicEmailMatch {
    if (!input) return { kind: 'new' };
    if (input.existingBrandId != null && input.existingBrandId !== input.submittingBrandId) {
        return { kind: 'hold' };
    }
    return { kind: 'review', accountIds: input.accountIds };
}

export function studioMatchNote(match: PublicEmailMatch): string | null {
    if (match.kind === 'new') return null;
    if (match.kind === 'hold') {
        return 'Email matches a person outside this brand. Confirm before linking. No inquiry was attached.';
    }
    if (match.accountIds.length === 0) {
        return 'Existing contact. No customer account was linked.';
    }
    return `Existing contact. Confirm before linking. Account ids: ${match.accountIds.join(', ')}.`;
}
