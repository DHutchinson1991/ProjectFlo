import { readCommandCenterFacts } from '../../../../../packages/frontend/src/features/workflow/inquiries/mappers/command-center-facts';

describe('commercial readiness presentation', () => {
    it('keeps a selected package distinct from recommendation-only evidence', () => {
        const selected = readCommandCenterFacts({
            selectedPackageId: 1,
            sourcePackageId: 1,
            responses: {
                package_path: 'pick',
                package_recommendation: {
                    outcome: 'available',
                    explanation: 'Wedding Package at £2,858.50 is the package for this occasion.',
                },
            },
        });
        expect(selected.packageSelected).toBe(true);
        expect(selected.packageReady).toBe(true);

        const recommendedOnly = readCommandCenterFacts({
            selectedPackageId: null,
            sourcePackageId: null,
            responses: {
                package_path: 'assist',
                bespoke_brief: 'A short film of the party.',
                package_recommendation: {
                    outcome: 'bespoke',
                    explanation: 'There is not a ready-made package.',
                    recommendedId: null,
                },
            },
        });
        expect(recommendedOnly.packageSelected).toBe(false);
        expect(recommendedOnly.packageReady).toBe(false);
    });

    it('preserves customer special requests when the studio views the deal', () => {
        const facts = readCommandCenterFacts({
            responses: {
                special_requests: 'Please film the speeches.',
                package_path: 'pick',
            },
        });
        expect(facts.specialRequests).toBe('Please film the speeches.');
    });
});
