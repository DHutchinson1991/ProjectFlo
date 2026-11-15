import { contactPhone, contactReady } from '../../../../frontend/src/features/workflow/inquiry-wizard/selectors/contact-answers';
import { packagePaymentTemplateId } from '../../../../frontend/src/features/workflow/inquiry-wizard/selectors/payment-preference';
import {
    applyWizardAnswer,
    buildPackageSubmission,
    filterOfferedPackages,
    inquiryNotesFromResponses,
} from '../../../../frontend/src/features/workflow/inquiry-wizard/selectors/package-offer';

const money = (amount: number) => `£${amount}`;

const catalogue = [
    { id: 10, name: 'Moonrise Wedding', brand_id: 1, is_active: true, category: 'Wedding', offer_order: 1, price: 2858 },
    { id: 11, name: 'Celebration', brand_id: 1, is_active: true, category: 'Wedding', offer_order: 2, price: 6200 },
    { id: 12, name: 'Other Brand Wedding', brand_id: 2, is_active: true, category: 'Wedding', offer_order: 1, price: 1500 },
    { id: 13, name: 'Retired', brand_id: 1, is_active: false, category: 'Wedding', offer_order: 0, price: 900 },
    { id: 14, name: 'Birthday Party', brand_id: 1, is_active: true, category: 'Birthday', offer_order: 1, price: 800 },
];

describe('offered packages', () => {
    it('keeps active packages for this brand and occasion', () => {
        const offered = filterOfferedPackages(catalogue, { brandId: 1, eventType: 'wedding' });
        expect(offered.map((pkg) => pkg.id)).toEqual([10, 11]);
    });

    it('returns no packages when the occasion has none', () => {
        expect(filterOfferedPackages(catalogue, { brandId: 1, eventType: 'corporate' })).toEqual([]);
    });
});

describe('package submission', () => {
    const offered = [
        { id: 10, name: 'Moonrise Wedding', price: 2000 },
        { id: 11, name: 'Celebration', price: 6200 },
    ];
    const answers = {
        event_type: 'wedding',
        venue_name: 'The Barn',
        guest_count_state: 'range',
        guest_count: '50 – 150',
        contact_first_name: 'Alex',
        budget_range: '£1,500 – £2,500',
        package_path: 'pick',
    };

    it('keeps the original answers and does not select the strong match for the customer', () => {
        const result = buildPackageSubmission({ responses: answers, offered, formatPrice: money });
        expect(result.recommendation.outcome).toBe('strong_match');
        expect(result.recommendation.recommendedId).toBe(10);
        expect(result.selectedPackageId).toBeNull();
        expect(result.responses.venue_name).toBe('The Barn');
        expect(result.responses.guest_count).toBe('50 – 150');
        expect(result.responses.contact_first_name).toBe('Alex');
        expect(result.responses.selected_package).toBeUndefined();
    });

    it('stores an explicit package choice and Decide later without a package id', () => {
        const chosen = buildPackageSubmission({
            responses: { ...answers, selected_package: '11' },
            offered,
            formatPrice: money,
        });
        expect(chosen.selectedPackageId).toBe(11);
        expect(chosen.responses.selected_package).toBe('11');
        expect(chosen.recommendation.recommendedId).toBe(10);

        const later = buildPackageSubmission({
            responses: { ...answers, selected_package: 'none' },
            offered,
            formatPrice: money,
        });
        expect(later.selectedPackageId).toBeNull();
        expect(later.responses.selected_package).toBe('none');
    });

    it('drops a package that is not in the current offer', () => {
        const result = buildPackageSubmission({
            responses: { ...answers, selected_package: '99', package_path: 'pick' },
            offered,
            formatPrice: money,
        });
        expect(result.selectedPackageId).toBeNull();
        expect(result.responses.selected_package).toBeUndefined();
        expect(result.responses.venue_name).toBe('The Barn');
    });

    it('does not keep a catalogue id after Design it with us', () => {
        const changed = applyWizardAnswer(
            { ...answers, selected_package: '10', payment_schedule_template_id: 4 },
            'package_path',
            'assist',
        );
        expect(changed.selected_package).toBeUndefined();
        expect(changed.payment_schedule_template_id).toBeUndefined();
        expect(changed.venue_name).toBe('The Barn');

        const result = buildPackageSubmission({
            responses: { ...changed, bespoke_brief: 'Film the speeches and the cake.' },
            offered,
            formatPrice: money,
        });
        expect(result.selectedPackageId).toBeNull();
        expect(result.responses.bespoke_brief).toBe('Film the speeches and the cake.');
    });

    it('clears the package when the occasion changes and keeps the venue', () => {
        const next = applyWizardAnswer({ ...answers, selected_package: '10' }, 'event_type', 'birthday');
        expect(next.event_type).toBe('birthday');
        expect(next.selected_package).toBeUndefined();
        expect(next.venue_name).toBe('The Barn');
    });

    it('can clear an optional budget without touching the other answers', () => {
        const next = applyWizardAnswer(answers, 'budget_range', null);
        expect(next.budget_range).toBeNull();
        expect(next.venue_name).toBe('The Barn');
        const result = buildPackageSubmission({ responses: next, offered, formatPrice: money });
        expect(result.recommendation.outcome).toBe('available');
        expect(result.recommendation.recommendedId).toBeNull();
    });
});

describe('inquiry notes', () => {
    it('keeps the bespoke brief when special requests are also present', () => {
        expect(inquiryNotesFromResponses({
            package_path: 'assist',
            bespoke_brief: 'A short film of the party.',
            special_requests: 'Please avoid flash.',
        })).toBe('A short film of the party.\n\nPlease avoid flash.');
    });
});

describe('payment preference', () => {
    it('uses the package plan and does not fill in a brand default', () => {
        expect(packagePaymentTemplateId({
            packagePath: 'pick',
            selectedPackage: '10',
            packageDefaultId: 2,
            activeTemplateIds: [1, 2],
        })).toBe(2);
        expect(packagePaymentTemplateId({
            packagePath: 'pick',
            selectedPackage: 'none',
            packageDefaultId: null,
            activeTemplateIds: [1],
        })).toBeNull();
        expect(packagePaymentTemplateId({
            packagePath: 'assist',
            selectedPackage: undefined,
            packageDefaultId: 1,
            activeTemplateIds: [1],
        })).toBeNull();
    });
});

describe('contact', () => {
    it('requires a first name and email, and treats phone as optional', () => {
        expect(contactReady({ contact_first_name: 'Alex', contact_email: 'alex@example.com' })).toBe(true);
        expect(contactReady({ contact_first_name: 'Alex', contact_email: 'not-an-email' })).toBe(false);
        expect(contactReady({ contact_first_name: '', contact_email: 'alex@example.com' })).toBe(false);
        expect(contactPhone('')).toBeUndefined();
        expect(contactPhone('07000 000000')).toBe('07000 000000');
    });
});
