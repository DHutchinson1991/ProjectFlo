import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bookingPaymentAmounts, previewScheduleAmounts } from './payment-schedule-amounts';

describe('previewScheduleAmounts', () => {
    it('splits an odd total so the instalments still add up', () => {
        const amounts = previewScheduleAmounts(1367.59, [
            { amount_type: 'PERCENT', amount_value: 50 },
            { amount_type: 'PERCENT', amount_value: 50 },
        ]);
        assert.deepEqual(amounts, [683.8, 683.79]);
        assert.equal(amounts[0] + amounts[1], 1367.59);
    });

    it('keeps a euro total exact as well', () => {
        const amounts = previewScheduleAmounts(1000, [
            { amount_type: 'PERCENT', amount_value: 50 },
            { amount_type: 'PERCENT', amount_value: 50 },
        ]);
        assert.equal(amounts.reduce((sum, amount) => sum + amount, 0), 1000);
    });

    it('uses stored euro milestones instead of a fresh template split', () => {
        const schedule = bookingPaymentAmounts(
            [
                { label: 'Final Balance', amount: '600', order_index: 1 },
                { label: 'Booking Deposit', amount: '400', order_index: 0 },
            ],
            1000,
            [
                { amount_type: 'PERCENT', amount_value: 50 },
                { amount_type: 'PERCENT', amount_value: 50 },
            ],
        );
        assert.equal(schedule.source, 'booking');
        assert.deepEqual(schedule.amounts, [400, 600]);
        assert.equal(schedule.amounts.reduce((sum, amount) => sum + amount, 0), 1000);
    });

    it('previews the template when nothing has been stored', () => {
        const schedule = bookingPaymentAmounts(null, 1000, [
            { amount_type: 'PERCENT', amount_value: 50 },
            { amount_type: 'PERCENT', amount_value: 50 },
        ]);
        assert.equal(schedule.source, 'template');
        assert.deepEqual(schedule.amounts, [500, 500]);
    });
});
