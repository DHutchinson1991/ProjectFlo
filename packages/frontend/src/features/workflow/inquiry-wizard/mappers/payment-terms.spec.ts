import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { visiblePaymentTemplates } from './payment-terms';
import type { NACtx } from '../types';
import type { PaymentScheduleTemplate } from '@/features/finance/payment-schedules/types';

const templates = [
    { id: 10, name: 'Package plan' },
    { id: 20, name: 'Brand plan A' },
    { id: 30, name: 'Brand plan B' },
] as PaymentScheduleTemplate[];

function ctx(partial: Partial<NACtx['responses']> & { packageDefaultId?: number | null }): NACtx {
    const packageDefaultId = partial.packageDefaultId ?? null;
    const { packageDefaultId: _drop, ...responses } = partial as typeof partial & { packageDefaultId?: number | null };
    return {
        responses: {
            package_path: 'pick',
            selected_package: '1',
            ...responses,
        },
        filteredPackages: [
            {
                id: 1,
                contents: { default_payment_schedule_template_id: packageDefaultId },
            } as NACtx['filteredPackages'][number],
        ],
    } as NACtx;
}

describe('visiblePaymentTemplates', () => {
    it('shows only the package plan when the selected package names an active plan', () => {
        const visible = visiblePaymentTemplates(ctx({ packageDefaultId: 10 }), templates);
        assert.deepEqual(visible.map((row) => row.id), [10]);
    });

    it('shows every brand plan when no package plan is bound', () => {
        const visible = visiblePaymentTemplates(
            ctx({ package_path: 'assist', selected_package: 'none', packageDefaultId: null }),
            templates,
        );
        assert.deepEqual(visible.map((row) => row.id), [10, 20, 30]);
    });
});
