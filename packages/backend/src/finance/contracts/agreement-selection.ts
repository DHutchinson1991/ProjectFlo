export interface AgreementRecord {
    id: number;
    status: string;
}

export type AgreementAction =
    | { type: 'keep-signed' }
    | { type: 'keep-sent' }
    | { type: 'send-draft'; contractId: number }
    | { type: 'compose' };

/**
 * What proposal acceptance may do. A signed agreement stays signed.
 * A contract already sent stays the one waiting for a signature.
 * A draft is sent once. A contract is composed only when the inquiry has none.
 */
export function nextAgreementAction(contracts: AgreementRecord[]): AgreementAction {
    const byNewest = [...contracts].sort((left, right) => right.id - left.id);
    if (byNewest.some((contract) => contract.status === 'Signed')) return { type: 'keep-signed' };
    if (byNewest.some((contract) => contract.status === 'Sent')) return { type: 'keep-sent' };
    const draft = byNewest.find((contract) => contract.status === 'Draft');
    if (draft) return { type: 'send-draft', contractId: draft.id };
    return { type: 'compose' };
}

/**
 * The client sees one agreement. A signed contract wins over a later sent copy,
 * so an accidental duplicate does not ask them to sign again.
 */
export function selectClientAgreement<T extends AgreementRecord>(contracts: T[]): T | null {
    const byNewest = [...contracts].sort((left, right) => right.id - left.id);
    return byNewest.find((contract) => contract.status === 'Signed')
        ?? byNewest.find((contract) => contract.status === 'Sent')
        ?? null;
}
