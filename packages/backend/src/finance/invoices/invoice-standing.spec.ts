import { invoiceStanding } from '@projectflo/shared';

describe('invoice standing', () => {
  it('keeps a generated draft separate from an issued invoice', () => {
    expect(invoiceStanding({ status: 'Draft' })).toEqual({ standing: 'created', label: 'Draft' });
    expect(invoiceStanding({ status: 'Sent', amountPaid: 0 })).toEqual({ standing: 'issued', label: 'Issued' });
  });

  it('does not call an issued invoice emailed unless the provider accepted it', () => {
    expect(invoiceStanding({
      status: 'Sent',
      emailAttemptedAt: '2026-11-10T00:00:00.000Z',
    }).label).toBe('Email not delivered');

    expect(invoiceStanding({
      status: 'Sent',
      emailAttemptedAt: '2026-11-10T00:00:00.000Z',
      emailAcceptedAt: '2026-11-10T00:00:01.000Z',
    })).toEqual({ standing: 'email_accepted', label: 'Emailed' });
  });

  it('treats a recorded payment as payment received', () => {
    expect(invoiceStanding({ status: 'Paid', amountPaid: 575.99 }).standing).toBe('payment_received');
  });
});
