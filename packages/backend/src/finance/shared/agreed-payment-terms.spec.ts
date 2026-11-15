import { allocatePercentAmounts } from '@projectflo/shared';
import { agreedPaymentCopy, packagePaymentSelection, resolveAgreedDueDate } from './agreed-payment-terms';

const pass2Milestones = [
  { label: 'Booking Deposit', amount: 575.99, dueDate: '2026-11-09' },
  { label: 'Final Balance', amount: 575.98, dueDate: '2027-05-13' },
];

describe('agreed payment terms', () => {
  it('splits the Pass 2 total 50/50 without losing a penny', () => {
    expect(allocatePercentAmounts(1151.97, [50, 50])).toEqual([575.99, 575.98]);
    expect(575.99 + 575.98).toBe(1151.97);
  });

  it('uses the booked milestone amounts in the contract, not a later template edit', () => {
    const copy = agreedPaymentCopy({
      currency: 'GBP',
      scheduleName: '50/50 Split',
      total: 1151.97,
      milestones: pass2Milestones,
      rules: [
        { label: 'Booking Deposit', amountType: 'PERCENT', amountValue: 25, triggerType: 'AFTER_BOOKING', triggerDays: 0 },
        { label: 'Final Balance', amountType: 'PERCENT', amountValue: 75, triggerType: 'BEFORE_EVENT', triggerDays: 14 },
      ],
    });

    expect(copy.depositAmount).toBe('£575.99');
    expect(copy.scheduleSummary).toContain('Final Balance: £575.98');
    expect(copy.scheduleSummary).not.toContain('25%');
    expect(copy.instalmentCount).toBe('2');
    expect(copy.finalBalanceTiming).toContain('2027');
  });

  it('keeps a past event-relative date visible and asks for a real due date', () => {
    const copy = agreedPaymentCopy({
      currency: 'GBP',
      scheduleName: '50/50 Split',
      total: 1367.59,
      bookingDate: '2026-11-15T12:00:00.000Z',
      milestones: [
        { label: 'Booking Deposit', amount: 683.8, dueDate: '2026-11-15T12:00:00.000Z' },
        { label: 'Final Balance', amount: 683.79, dueDate: '2026-11-05T12:00:00.000Z' },
      ],
    });
    expect(copy.scheduleSummary).toContain('£683.80');
    expect(copy.scheduleSummary).toContain('£683.79');
    expect(copy.scheduleSummary).toContain('5 November 2026');
    expect(copy.scheduleSummary).toContain('Agree a due date before signing.');
    expect(copy.scheduleSummary).not.toContain('Final Balance: £683.79 due 15 November 2026');
    expect(copy.finalBalanceTiming).toContain('once a due date has been agreed');
    expect(copy.finalBalanceTiming).not.toContain('on 15 November 2026');
  });

  it('keeps a signed booking on its own template when the package default changes', () => {
    expect(packagePaymentSelection({
      signed: true,
      packageTemplateId: 9,
      currentTemplateId: 1,
    })).toEqual({ nextTemplateId: 1, applyToDraft: false });
  });

  it('applies the package default when the package is selected and nothing is signed', () => {
    expect(packagePaymentSelection({
      signed: false,
      packageTemplateId: 1,
      currentTemplateId: null,
    })).toEqual({ nextTemplateId: 1, applyToDraft: true });
  });

  it('accepts a revised due date on an unsigned booking and refuses a signed one', () => {
    expect(resolveAgreedDueDate({
      signed: false,
      dueDate: '2026-12-01',
      today: '2026-11-15',
    })).toEqual({ dueDate: '2026-12-01' });
    expect(resolveAgreedDueDate({
      signed: false,
      dueDate: '2026-11-15T18:00:00.000Z',
      today: '2026-11-15',
    })).toEqual({ dueDate: '2026-11-15' });
    expect(() => resolveAgreedDueDate({
      signed: false,
      dueDate: '2026-11-05',
      today: '2026-11-15',
    })).toThrow('not already past');
    expect(() => resolveAgreedDueDate({
      signed: true,
      dueDate: '2026-12-01',
      today: '2026-11-15',
    })).toThrow('Signed contracts');
  });

  it('leaves an inquiry override alone when the package has no payment default', () => {
    expect(packagePaymentSelection({
      signed: false,
      packageTemplateId: null,
      currentTemplateId: 4,
    })).toEqual({ nextTemplateId: 4, applyToDraft: false });
  });
});
