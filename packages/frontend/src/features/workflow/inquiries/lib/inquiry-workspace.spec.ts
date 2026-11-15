import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    parseCommercialStep,
    parseInquiryTab,
    readBookingStage,
    readCommercialHeadline,
    readInquiryGaps,
    readInquiryNextAction,
    readWorkingQuote,
    workspaceForSection,
} from './inquiry-workspace';

describe('inquiry workspace navigation', () => {
    it('maps the old tab names onto the five workspaces', () => {
        assert.equal(parseInquiryTab('inquiry'), 'overview');
        assert.equal(parseInquiryTab('schedule'), 'event-plan');
        assert.equal(parseInquiryTab('content'), 'content');
        assert.equal(parseInquiryTab('films'), 'content');
        assert.equal(parseInquiryTab('proposal'), 'booking');
        assert.equal(parseInquiryTab('commercial'), 'booking');
        assert.equal(parseInquiryTab(null), 'overview');
    });

    it('sends commercial sections to the right step', () => {
        assert.deepEqual(workspaceForSection('films-section'), { tab: 'content' });
        assert.deepEqual(workspaceForSection('quotes-section'), { tab: 'booking', step: 'quote' });
        assert.deepEqual(workspaceForSection('contracts-section'), { tab: 'booking', step: 'agreement' });
        assert.equal(parseCommercialStep('scope'), 'package');
        assert.equal(parseCommercialStep('nope'), 'package');
    });
});

describe('commercial headline', () => {
    it('ignores a non-primary draft and keeps the estimate', () => {
        const headline = readCommercialHeadline({
            quotes: [{ status: 'Draft', is_primary: false, total_amount: 1000, currency: 'EUR', title: 'EUR currency check' }],
            estimates: [{ is_primary: true, total_amount: 2858.5, currency: 'GBP' }],
            packageSelected: true,
            fallbackCurrency: 'GBP',
        });
        assert.equal(headline.label, 'Estimate');
        assert.equal(headline.amount, 2858.5);
        assert.equal(headline.currency, 'GBP');
    });

    it('uses the primary quote currency even when the brand is pounds', () => {
        const headline = readCommercialHeadline({
            quotes: [{ status: 'Draft', is_primary: true, total_amount: 1000, currency: 'EUR', quote_number: 'Q-1' }],
            estimates: [{ is_primary: true, total_amount: 2858.5, currency: 'GBP' }],
            packageSelected: true,
            fallbackCurrency: 'GBP',
        });
        assert.equal(headline.label, 'Working quote');
        assert.equal(headline.currency, 'EUR');
        assert.equal(headline.amount, 1000);
    });

    it('prefers an accepted quote over another primary draft', () => {
        const working = readWorkingQuote([
            { status: 'Draft', is_primary: true, total_amount: 1000, currency: 'EUR' },
            { status: 'Accepted', is_primary: false, total_amount: 2858.5, currency: 'GBP' },
        ]);
        assert.equal(working?.currency, 'GBP');
        assert.equal(working?.status, 'Accepted');
    });
});

describe('next action', () => {
    it('asks for the event date before pricing when nothing has been sent', () => {
        const action = readInquiryNextAction({
            dateIsExact: false,
            venueNeedsAttention: true,
            discoveryComplete: false,
            packageSelected: true,
            hasEstimate: true,
            hasWorkingQuote: false,
            proposalSent: false,
            proposalAccepted: false,
            contractSigned: false,
        });
        assert.equal(action.title, 'Confirm event date');
        assert.equal(action.tab, 'overview');
    });

    it('opens the project once the inquiry is booked', () => {
        const action = readInquiryNextAction({
            projectId: 133,
            dateIsExact: true,
            venueNeedsAttention: false,
            discoveryComplete: true,
            packageSelected: true,
            hasEstimate: true,
            hasWorkingQuote: true,
            proposalSent: true,
            proposalAccepted: true,
            contractSigned: true,
        });
        assert.equal(action.href, '/projects/133');
        assert.equal(readBookingStage({
            projectId: 133,
            packageSelected: true,
            hasEstimate: true,
            hasWorkingQuote: true,
            proposalSent: true,
            proposalAccepted: true,
            contractSigned: true,
        }).label, 'Booked');
    });
});

describe('inquiry gaps', () => {
    const base = {
        hasCustomer: true,
        dateState: 'unknown' as const,
        ceremonyKnown: true,
        receptionKnown: true,
        discoveryComplete: false,
        packageSelected: false,
        hasWorkingQuote: false,
        proposalAccepted: false,
        contractSigned: false,
    };

    it('treats an explicit unknown date as recorded and still lists the open booking steps', () => {
        const labels = readInquiryGaps(base).map((gap) => gap.label);
        assert.equal(labels.includes('Event date, or an explicit unknown date'), false);
        assert.equal(labels.includes('Discovery answers'), true);
        assert.equal(labels.includes('Package'), true);
    });

    it('clears the list once the inquiry has a booked project', () => {
        assert.deepEqual(readInquiryGaps({ ...base, projectId: 333 }), []);
    });
});
