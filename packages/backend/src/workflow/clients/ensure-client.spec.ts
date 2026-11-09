import { pickInquiryForClient, shouldRetargetClientInquiry } from './ensure-client';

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
});
