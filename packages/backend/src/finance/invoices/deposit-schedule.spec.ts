import {
  balanceDueDate,
  describeDepositPosition,
  depositDueDate,
  dueDateForScheduleRule,
  formatUtcDay,
  invoiceCategoryLines,
  pickDepositInvoice,
  planMilestoneRepair,
  splitInvoiceTotals,
} from './deposit-schedule';

describe('deposit schedule', () => {
  const deposit = {
    id: 1,
    status: 'Sent',
    dueDate: new Date('2026-11-01T12:00:00.000Z'),
    orderIndex: 0,
  };
  const balance = {
    id: 2,
    status: 'Sent',
    dueDate: new Date('2026-11-12T12:00:00.000Z'),
    orderIndex: 1,
  };

  it('splits a quote into two invoices that add back up', () => {
    const [first, second] = splitInvoiceTotals(355.33);
    expect(first + second).toBeCloseTo(355.33, 2);
    expect(first).toBe(177.67);
    expect(second).toBe(177.66);
  });

  it('puts the deposit on the booking day and the balance 30 days before the wedding', () => {
    expect(depositDueDate(new Date('2026-11-07T18:30:00.000Z')).toISOString()).toBe('2026-11-07T12:00:00.000Z');
    expect(balanceDueDate(new Date('2026-12-12T12:00:00.000Z')).toISOString()).toBe('2026-11-12T12:00:00.000Z');
    expect(formatUtcDay(balanceDueDate(new Date('2026-12-12T12:00:00.000Z')))).toBe('12 November 2026');
  });

  it('picks the lowest milestone as the deposit, even when it is due later', () => {
    const chosen = pickDepositInvoice([
      { ...balance, dueDate: new Date('2026-11-01T12:00:00.000Z') },
      { ...deposit, dueDate: new Date('2026-12-01T12:00:00.000Z') },
    ]);
    expect(chosen?.id).toBe(1);
  });

  it('falls back to the earliest due date when milestones have no order', () => {
    const chosen = pickDepositInvoice([
      { ...balance, orderIndex: null },
      { ...deposit, orderIndex: null, dueDate: new Date('2026-10-01T12:00:00.000Z') },
    ]);
    expect(chosen?.id).toBe(1);
  });

  it('keeps the balance outstanding after the deposit is paid', () => {
    const position = describeDepositPosition([{ ...deposit, status: 'Paid' }, balance]);
    expect(position.depositPaid).toBe(true);
    expect(position.balanceOutstanding).toBe(true);
    expect(position.balanceDueDate?.toISOString()).toBe('2026-11-12T12:00:00.000Z');
  });

  it('ignores a cancelled invoice when choosing the deposit', () => {
    const position = describeDepositPosition([
      { ...deposit, status: 'Cancelled' },
      { ...balance, orderIndex: 0, status: 'Paid' },
    ]);
    expect(position.depositPaid).toBe(true);
    expect(position.hasBalance).toBe(false);
  });

  it('retimes a 50/50, a 3-way, and a single upfront schedule from their rules', () => {
    const booking = new Date('2026-11-07T18:30:00.000Z');
    const wedding = new Date('2026-12-12T12:00:00.000Z');
    const half = planMilestoneRepair({
      quoteTotal: 355.33,
      quoteSubtotal: 355.33,
      bookingDate: booking,
      eventDate: wedding,
      milestones: [
        { orderIndex: 0, amount: 1, dueDate: booking, label: 'Booking Deposit' },
        { orderIndex: 1, amount: 1, dueDate: wedding, label: 'Final Balance' },
      ],
      rules: [
        { amountType: 'PERCENT', amountValue: 50, triggerType: 'AFTER_BOOKING', triggerDays: 0, orderIndex: 0 },
        { amountType: 'PERCENT', amountValue: 50, triggerType: 'BEFORE_EVENT', triggerDays: 30, orderIndex: 1 },
      ],
    });
    expect(half.map((row) => row.amount)).toEqual([177.67, 177.66]);
    expect(half[0].dueDate.toISOString()).toBe('2026-11-07T12:00:00.000Z');
    expect(half[1].dueDate.toISOString()).toBe('2026-11-12T12:00:00.000Z');

    const three = planMilestoneRepair({
      quoteTotal: 300,
      quoteSubtotal: 300,
      bookingDate: booking,
      eventDate: new Date('2027-02-12T12:00:00.000Z'),
      milestones: [
        { orderIndex: 0, amount: 1, dueDate: booking, label: 'Deposit' },
        { orderIndex: 1, amount: 1, dueDate: booking, label: 'Second' },
        { orderIndex: 2, amount: 1, dueDate: booking, label: 'Final' },
      ],
      rules: [
        { amountType: 'PERCENT', amountValue: 34, triggerType: 'AFTER_BOOKING', triggerDays: 0, orderIndex: 0 },
        { amountType: 'PERCENT', amountValue: 33, triggerType: 'BEFORE_EVENT', triggerDays: 60, orderIndex: 1 },
        { amountType: 'PERCENT', amountValue: 33, triggerType: 'BEFORE_EVENT', triggerDays: 30, orderIndex: 2 },
      ],
    });
    expect(three.reduce((sum, row) => sum + row.amount, 0)).toBeCloseTo(300, 2);
    expect(three[1].dueDate.toISOString()).toBe('2026-12-14T12:00:00.000Z');
    expect(three[2].dueDate.toISOString()).toBe('2027-01-13T12:00:00.000Z');

    const upfront = planMilestoneRepair({
      quoteTotal: 1000,
      quoteSubtotal: 1000,
      bookingDate: booking,
      eventDate: wedding,
      milestones: [{ orderIndex: 0, amount: 1, dueDate: wedding, label: 'Full Payment' }],
      rules: [
        { amountType: 'PERCENT', amountValue: 100, triggerType: 'AFTER_BOOKING', triggerDays: 0, orderIndex: 0 },
      ],
    });
    expect(upfront).toEqual([
      expect.objectContaining({ amount: 1000, dueDate: depositDueDate(booking) }),
    ]);
  });

  it('keeps stored shares when the schedule rules do not match the milestones', () => {
    const booking = new Date('2026-11-07T12:00:00.000Z');
    const planned = planMilestoneRepair({
      quoteTotal: 100,
      quoteSubtotal: 80,
      bookingDate: booking,
      eventDate: booking,
      milestones: [
        { orderIndex: 0, amount: 25, dueDate: booking, label: 'Retainer' },
        { orderIndex: 1, amount: 75, dueDate: new Date('2026-11-12T12:00:00.000Z'), label: 'Balance' },
      ],
      rules: [],
    });
    expect(planned.map((row) => row.amount)).toEqual([25, 75]);
    expect(planned.map((row) => row.subtotal)).toEqual([20, 60]);
    expect(planned[1].dueDate.toISOString()).toBe('2026-11-12T12:00:00.000Z');
  });

  it('does not put a before-event milestone earlier than the booking day', () => {
    const booking = new Date('2026-11-20T12:00:00.000Z');
    const wedding = new Date('2026-11-25T12:00:00.000Z');
    expect(dueDateForScheduleRule('BEFORE_EVENT', 30, booking, wedding).toISOString())
      .toBe('2026-11-20T12:00:00.000Z');
  });

  it('makes category lines add up to the invoice subtotal', () => {
    const lines = invoiceCategoryLines(
      [
        { category: 'Planning', quantity: 1, unit_price: 200 },
        { category: 'Coverage', quantity: 1, unit_price: 155.33 },
      ],
      355.33,
      177.67,
      'Booking Deposit',
    );
    const sum = lines.reduce((total, line) => total + line.unit_price, 0);
    expect(sum).toBeCloseTo(177.67, 2);
  });
});
