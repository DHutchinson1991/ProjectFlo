import { nextAgreementAction, selectClientAgreement } from './agreement-selection';

describe('agreement selection', () => {
    it('composes the first contract when the inquiry has none', () => {
        expect(nextAgreementAction([])).toEqual({ type: 'compose' });
    });

    it('sends the existing draft once', () => {
        expect(nextAgreementAction([
            { id: 10, status: 'Draft' },
        ])).toEqual({ type: 'send-draft', contractId: 10 });
    });

    it('does not create another contract when one is already sent', () => {
        expect(nextAgreementAction([
            { id: 10, status: 'Draft' },
            { id: 11, status: 'Sent' },
        ])).toEqual({ type: 'keep-sent' });
    });

    it('does not replace a signed agreement, even when a later contract is waiting', () => {
        expect(nextAgreementAction([
            { id: 236, status: 'Signed' },
            { id: 237, status: 'Sent' },
        ])).toEqual({ type: 'keep-signed' });
    });

    it('shows the client the signed agreement rather than a newer sent copy', () => {
        const chosen = selectClientAgreement([
            { id: 237, status: 'Sent', title: 'Professional Services Agreement' },
            { id: 236, status: 'Signed', title: 'Riley Due verification agreement' },
        ]);
        expect(chosen?.id).toBe(236);
        expect(chosen?.status).toBe('Signed');
    });

    it('shows the client the sent agreement when nothing is signed', () => {
        const chosen = selectClientAgreement([
            { id: 4, status: 'Draft' },
            { id: 5, status: 'Sent' },
        ]);
        expect(chosen?.id).toBe(5);
    });
});
