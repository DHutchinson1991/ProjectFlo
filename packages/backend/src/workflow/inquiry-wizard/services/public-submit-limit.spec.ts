import { publicSubmitAllowed } from './public-submit-limit';

describe('public inquiry submit limit', () => {
    it('allows a short burst and then asks the caller to wait', () => {
        const key = `spec-${Date.now()}`;
        for (let i = 0; i < 8; i += 1) {
            expect(publicSubmitAllowed(key, 1_000)).toBe(true);
        }
        expect(publicSubmitAllowed(key, 1_000)).toBe(false);
        expect(publicSubmitAllowed(key, 1_000 + 15 * 60 * 1000)).toBe(true);
    });
});
