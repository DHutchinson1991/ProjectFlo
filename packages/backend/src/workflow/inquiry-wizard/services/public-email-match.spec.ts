import { classifyPublicEmail, studioMatchNote } from './public-email-match';

describe('public inquiry email match', () => {
    it('creates a new inquiry when the email is new', () => {
        expect(classifyPublicEmail(null)).toEqual({ kind: 'new' });
        expect(studioMatchNote({ kind: 'new' })).toBeNull();
    });

    it('does not link one existing account and keeps the note free of names', () => {
        const match = classifyPublicEmail({ existingBrandId: 1, submittingBrandId: 1, accountIds: [232] });
        expect(match).toEqual({ kind: 'review', accountIds: [232] });
        expect(studioMatchNote(match)).toBe('Existing contact. Confirm before linking. Account ids: 232.');
        expect(studioMatchNote(match)).not.toMatch(/pass|moonrise|@/i);
    });

    it('does not choose among several accounts', () => {
        const match = classifyPublicEmail({ existingBrandId: 1, submittingBrandId: 1, accountIds: [232, 331] });
        expect(match).toEqual({ kind: 'review', accountIds: [232, 331] });
    });

    it('holds an email from another brand without naming that brand', () => {
        const match = classifyPublicEmail({ existingBrandId: 2, submittingBrandId: 1, accountIds: [9] });
        expect(match.kind).toBe('hold');
        const note = studioMatchNote(match);
        expect(note).toMatch(/outside this brand/i);
        expect(note).not.toMatch(/layer|brand 2|@/i);
    });
});
