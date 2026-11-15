export interface AccountMatch {
    id: number;
    displayName: string | null;
}

export type AccountChoice =
    | { kind: 'create' }
    | { kind: 'use'; clientId: number }
    | { kind: 'selection_required'; accounts: AccountMatch[] }
    | { kind: 'not_a_member' };

/**
 * Zero matches create an account. One match uses it. More than one match
 * waits for an explicit client id. An explicit id is accepted only when it
 * is already one of this contact's accounts in the brand.
 */
export function resolveAccountChoice(matches: AccountMatch[], explicitClientId?: number): AccountChoice {
    if (explicitClientId != null) {
        return matches.some((match) => match.id === explicitClientId)
            ? { kind: 'use', clientId: explicitClientId }
            : { kind: 'not_a_member' };
    }
    if (matches.length === 0) return { kind: 'create' };
    if (matches.length === 1) return { kind: 'use', clientId: matches[0].id };
    return { kind: 'selection_required', accounts: matches };
}

export class AccountSelectionRequiredError extends Error {
    readonly code = 'ACCOUNT_SELECTION_REQUIRED';

    constructor(readonly accounts: AccountMatch[]) {
        super('Choose which customer account this inquiry belongs to.');
        this.name = 'AccountSelectionRequiredError';
    }
}

export class AccountBrandMismatchError extends Error {
    readonly code = 'ACCOUNT_BRAND_MISMATCH';

    constructor() {
        super('This contact belongs to another brand.');
        this.name = 'AccountBrandMismatchError';
    }
}

export class AccountNotAvailableError extends Error {
    readonly code = 'ACCOUNT_NOT_AVAILABLE';

    constructor() {
        super('That customer account does not include this contact.');
        this.name = 'AccountNotAvailableError';
    }
}
