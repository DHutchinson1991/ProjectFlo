import { buildBookingConfirmationMessage, buildReceiptMessage, parseReceiptInvoiceId, receiptLogType } from './booking-messages';

describe('booking messages', () => {
  it('builds a deposit receipt the couple can read', () => {
    const message = buildReceiptMessage({
      firstName: 'Mary',
      brandName: 'Moonrise Films',
      amountLabel: '£177.67',
      invoiceNumber: 'INV-75-1',
      method: 'Bank Transfer',
      paidOnLabel: '7 November 2026',
    });

    expect(message).toContain('Hi Mary,');
    expect(message).toContain('£177.67');
    expect(message).toContain('INV-75-1');
    expect(message).toContain('Bank Transfer');
    expect(message).toContain('7 November 2026');
    expect(message).toContain('payments page');
  });

  it('builds a confirmation with the date, package, deposit, and balance', () => {
    const message = buildBookingConfirmationMessage({
      firstName: 'Mary',
      brandName: 'Moonrise Films',
      weddingDateLabel: '12 December 2026',
      packageName: 'Wedding Package',
      depositLabel: '£177.67',
      balanceLabel: '£177.66',
      balanceDueLabel: '12 November 2026',
    });

    expect(message).toContain('12 December 2026');
    expect(message).toContain('Wedding Package');
    expect(message).toContain('Deposit received: £177.67');
    expect(message).toContain('Balance: £177.66, due 12 November 2026');
    expect(message).toContain('remaining balance is due on 12 November 2026');
  });

  it('omits the balance when nothing is left to pay', () => {
    const message = buildBookingConfirmationMessage({
      firstName: 'Mary',
      brandName: 'Moonrise Films',
      weddingDateLabel: '12 December 2026',
      packageName: 'Wedding Package',
      depositLabel: '£355.33',
      balanceLabel: null,
      balanceDueLabel: null,
    });

    expect(message).not.toContain('Balance:');
    expect(message).toContain('record of what you\'ve paid');
  });

  it('round-trips a receipt log type', () => {
    expect(parseReceiptInvoiceId(receiptLogType(75))).toBe(75);
    expect(parseReceiptInvoiceId('booking_confirmation')).toBeNull();
  });
});
