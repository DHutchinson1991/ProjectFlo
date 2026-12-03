import { isAccountLinkPending, pickInquiryForClient, shouldRetargetClientInquiry } from './ensure-client';
import { resolveAccountChoice } from './account-choice';

describe('ensure client inquiry link', () => {
    it('replaces a missing or booked inquiry and keeps an open one', () => {
        expect(shouldRetargetClientInquiry(null)).toBe(true);
        expect(shouldRetargetClientInquiry({ status: 'Booked', archivedAt: null })).toBe(true);
        expect(shouldRetargetClientInquiry({ status: 'New', archivedAt: new Date() })).toBe(true);
        expect(shouldRetargetClientInquiry({ status: 'Discovery_Call', archivedAt: null })).toBe(false);
    });

    it('picks the newest open inquiry, then the newest booked one', () => {
        const booked = { id: 9, status: 'Booked', archivedAt: null };
        const open = { id: 4, status: 'New', archivedAt: null };
        expect(pickInquiryForClient([booked, open])?.id).toBe(4);
        expect(pickInquiryForClient([
            { id: 2, status: 'Booked', archivedAt: null },
            { id: 8, status: 'Booked', archivedAt: null },
        ])?.id).toBe(8);
        expect(pickInquiryForClient([])).toBeNull();
    });

    it('recognises inquiries left pending for account confirmation', () => {
        expect(isAccountLinkPending({ account_link_pending: 'true' })).toBe(true);
        expect(isAccountLinkPending({ account_link_pending: true })).toBe(true);
        expect(isAccountLinkPending({ account_link_pending: 'false' })).toBe(false);
        expect(isAccountLinkPending(null)).toBe(false);
        expect(isAccountLinkPending({})).toBe(false);
    });
});

describe('account choice', () => {
    it('uses the only account and refuses to guess between two', () => {
        const only = [{ id: 4, displayName: 'Pass Two' }];
        const two = [...only, { id: 9, displayName: 'Lee Events' }];
        expect(resolveAccountChoice([])).toEqual({ kind: 'create' });
        expect(resolveAccountChoice(only)).toEqual({ kind: 'use', clientId: 4 });
        expect(resolveAccountChoice(two)).toEqual({ kind: 'selection_required', accounts: two });
        expect(resolveAccountChoice(two, 9)).toEqual({ kind: 'use', clientId: 9 });
        expect(resolveAccountChoice(two, 3)).toEqual({ kind: 'not_a_member' });
    });
});
