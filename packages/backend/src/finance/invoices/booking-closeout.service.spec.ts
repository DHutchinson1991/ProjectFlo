import { BadRequestException } from '@nestjs/common';
import { BookingCloseoutService } from './booking-closeout.service';
import { BOOKING_CONFIRMATION_TYPE, receiptLogType } from './booking-messages';

function paidDeposit() {
  return {
    id: 9,
    status: 'Paid',
    due_date: new Date('2026-11-07T12:00:00.000Z'),
    amount: 177.67,
    currency: 'GBP',
    invoice_number: 'INV-75-1',
    payment_method: 'Bank Transfer',
    milestone: { order_index: 0 },
    payments: [{
      id: 3,
      payment_date: new Date('2026-11-07T12:00:00.000Z'),
      payment_method: 'Bank Transfer',
      amount: 177.67,
    }],
  };
}

function balanceInvoice() {
  return {
    id: 10,
    status: 'Sent',
    due_date: new Date('2026-11-12T12:00:00.000Z'),
    amount: 177.66,
    currency: 'GBP',
    invoice_number: 'INV-75-2',
    payment_method: 'Bank Transfer',
    milestone: { order_index: 1 },
    payments: [],
  };
}

describe('BookingCloseoutService', () => {
  const tasks = {
    autoCompleteByName: jest.fn(),
    reopenByName: jest.fn(),
  };

  function serviceWith(prisma: Record<string, unknown>) {
    return new BookingCloseoutService(prisma as never, tasks as never);
  }

  beforeEach(() => {
    tasks.autoCompleteByName.mockReset();
    tasks.reopenByName.mockReset();
  });

  it('refuses a receipt until the deposit invoice is paid', async () => {
    const deposit = { ...paidDeposit(), status: 'Sent', payments: [] };
    const prisma = {
      inquiries: { findUnique: jest.fn().mockResolvedValue(inquiryRow()) },
      invoices: { findMany: jest.fn().mockResolvedValue([deposit, balanceInvoice()]) },
      brands: { findUnique: jest.fn().mockResolvedValue({ name: 'Moonrise Films', display_name: 'Moonrise Films', currency: 'GBP' }) },
    };

    await expect(serviceWith(prisma).sendReceipt(75, 9)).rejects.toBeInstanceOf(BadRequestException);
    expect(tasks.autoCompleteByName).not.toHaveBeenCalled();
  });

  it('records the receipt and completes Send Receipt', async () => {
    const created = { communication_date: new Date('2026-11-07T15:00:00.000Z') };
    const prisma = {
      inquiries: { findUnique: jest.fn().mockResolvedValue(inquiryRow()) },
      invoices: { findMany: jest.fn().mockResolvedValue([paidDeposit(), balanceInvoice()]) },
      brands: { findUnique: jest.fn().mockResolvedValue({ name: 'Moonrise Films', display_name: 'Moonrise Films', currency: 'GBP' }) },
      communications_log: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(created),
      },
      payments: { update: jest.fn().mockResolvedValue({}) },
    };

    const result = await serviceWith(prisma).sendReceipt(75, 9);

    expect(result.message).toContain('£177.67');
    expect(prisma.communications_log.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ type: receiptLogType(9), contact_id: 4, project_id: 34 }),
    }));
    expect(prisma.payments.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { receipt_url: '/portal/token-34/payments' },
    }));
    expect(tasks.autoCompleteByName).toHaveBeenCalledWith(75, 'Send Receipt', undefined, true);
  });

  it('withdraws the receipt and the confirmation when the deposit is voided', async () => {
    const deposit = { ...paidDeposit(), status: 'Sent', payments: [] };
    const prisma = {
      inquiries: { findUnique: jest.fn().mockResolvedValue(inquiryRow()) },
      invoices: { findMany: jest.fn().mockResolvedValue([deposit, balanceInvoice()]) },
      brands: { findUnique: jest.fn().mockResolvedValue(null) },
      communications_log: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      payments: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };

    await serviceWith(prisma).withdrawIfDepositUnpaid(75, 9);

    expect(prisma.communications_log.deleteMany).toHaveBeenCalledWith({
      where: {
        contact_id: 4,
        OR: [{ type: receiptLogType(9) }, { type: BOOKING_CONFIRMATION_TYPE }],
      },
    });
    expect(tasks.reopenByName).toHaveBeenCalledWith(75, 'Send Receipt');
    expect(tasks.reopenByName).toHaveBeenCalledWith(75, 'Send Booking Confirmation');
  });
});

function inquiryRow() {
  return {
    id: 75,
    status: 'Booked',
    wedding_date: new Date('2026-12-12T12:00:00.000Z'),
    contact_id: 4,
    contact: { first_name: 'Mary', brand_id: 1 },
    selected_package: { name: 'Wedding Package', currency: 'GBP' },
    project: {
      id: 34,
      wedding_date: new Date('2026-12-12T12:00:00.000Z'),
      portal_token: 'token-34',
      source_package: { name: 'Wedding Package' },
    },
  };
}
