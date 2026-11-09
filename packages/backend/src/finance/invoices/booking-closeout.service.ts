import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { InquiryTasksService } from '../../workflow/tasks/inquiry/services/inquiry-tasks.service';
import { pickDepositInvoice } from './deposit-schedule';
import {
  BOOKING_CONFIRMATION_TASK,
  BOOKING_CONFIRMATION_TYPE,
  RECEIPT_TASK,
  buildBookingConfirmationMessage,
  buildReceiptMessage,
  formatCloseoutDay,
  formatCloseoutMoney,
  parseReceiptInvoiceId,
  receiptLogType,
} from './booking-messages';

type CloseoutInvoice = Prisma.invoicesGetPayload<{
  include: {
    payments: true;
    milestone: { select: { order_index: true } };
  };
}>;

@Injectable()
export class BookingCloseoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inquiryTasksService: InquiryTasksService,
  ) {}

  async getCloseout(inquiryId: number) {
    const context = await this.loadContext(inquiryId);
    const logs = await this.prisma.communications_log.findMany({
      where: {
        contact_id: context.inquiry.contact_id,
        OR: [
          { type: { startsWith: 'receipt:' } },
          { type: BOOKING_CONFIRMATION_TYPE },
        ],
      },
      orderBy: { communication_date: 'desc' },
    });

    const receipt = logs.find((log) => parseReceiptInvoiceId(log.type) != null);
    const confirmation = logs.find((log) => log.type === BOOKING_CONFIRMATION_TYPE);
    const receiptInvoiceId = receipt ? parseReceiptInvoiceId(receipt.type) : null;

    return {
      receipt: receipt && receiptInvoiceId
        ? {
          invoiceId: receiptInvoiceId,
          sentAt: receipt.communication_date,
          message: receipt.notes ?? '',
        }
        : null,
      confirmation: confirmation
        ? { sentAt: confirmation.communication_date, message: confirmation.notes ?? '' }
        : null,
    };
  }

  async sendReceipt(inquiryId: number, invoiceId: number) {
    const context = await this.loadContext(inquiryId);
    const deposit = this.depositInvoice(context.invoices);
    if (!deposit || deposit.id !== invoiceId) {
      throw new BadRequestException('A receipt is sent for the booking deposit.');
    }
    if (deposit.status !== 'Paid') {
      throw new BadRequestException('The deposit invoice is not paid yet.');
    }

    const payment = latestPayment(deposit.payments);
    const currency = deposit.currency || context.brand?.currency || context.inquiry.selected_package?.currency || 'GBP';
    const paidOn = payment?.payment_date ?? new Date();
    const message = buildReceiptMessage({
      firstName: context.inquiry.contact.first_name?.trim() || 'there',
      brandName: brandLabel(context.brand),
      amountLabel: formatCloseoutMoney(Number(deposit.amount), currency),
      invoiceNumber: deposit.invoice_number,
      method: payment?.payment_method || deposit.payment_method || 'Bank Transfer',
      paidOnLabel: formatCloseoutDay(paidOn),
    });

    const saved = await this.saveMessage(
      context.inquiry.contact_id,
      context.project?.id ?? null,
      receiptLogType(deposit.id),
      message,
    );

    if (payment && context.project?.portal_token) {
      await this.prisma.payments.update({
        where: { id: payment.id },
        data: { receipt_url: `/portal/${context.project.portal_token}/payments` },
      });
    }

    await this.inquiryTasksService.autoCompleteByName(inquiryId, RECEIPT_TASK, undefined, true);

    return { invoiceId: deposit.id, sentAt: saved.communication_date, message };
  }

  async sendBookingConfirmation(inquiryId: number) {
    const context = await this.loadContext(inquiryId);
    const booked = context.inquiry.status === 'Booked' || !!context.project;
    if (!booked) {
      throw new BadRequestException('Book the wedding before sending the confirmation.');
    }

    const deposit = this.depositInvoice(context.invoices);
    if (!deposit || deposit.status !== 'Paid') {
      throw new BadRequestException('Confirm the deposit before sending the booking confirmation.');
    }

    const weddingDate = context.project?.wedding_date ?? context.inquiry.wedding_date;
    if (!weddingDate) {
      throw new BadRequestException('The wedding date is missing.');
    }

    const currency = deposit.currency || context.brand?.currency || context.inquiry.selected_package?.currency || 'GBP';
    const balance = this.balancePosition(context.invoices, deposit.id);
    const message = buildBookingConfirmationMessage({
      firstName: context.inquiry.contact.first_name?.trim() || 'there',
      brandName: brandLabel(context.brand),
      weddingDateLabel: formatCloseoutDay(weddingDate),
      packageName: context.inquiry.selected_package?.name
        ?? context.project?.source_package?.name
        ?? 'your package',
      depositLabel: formatCloseoutMoney(Number(deposit.amount), currency),
      balanceLabel: balance.amount > 0 ? formatCloseoutMoney(balance.amount, currency) : null,
      balanceDueLabel: balance.dueDate ? formatCloseoutDay(balance.dueDate) : null,
    });

    const saved = await this.saveMessage(
      context.inquiry.contact_id,
      context.project?.id ?? null,
      BOOKING_CONFIRMATION_TYPE,
      message,
    );
    await this.inquiryTasksService.autoCompleteByName(inquiryId, BOOKING_CONFIRMATION_TASK, undefined, true);

    return { sentAt: saved.communication_date, message };
  }

  /**
   * The deposit is no longer fully paid, so the receipt and the confirmation
   * that quoted it are withdrawn.
   */
  async withdrawIfDepositUnpaid(inquiryId: number, invoiceId: number) {
    const context = await this.loadContext(inquiryId);
    const deposit = this.depositInvoice(context.invoices);
    if (!deposit || deposit.id !== invoiceId || deposit.status === 'Paid') return;

    await this.prisma.communications_log.deleteMany({
      where: {
        contact_id: context.inquiry.contact_id,
        OR: [
          { type: receiptLogType(invoiceId) },
          { type: BOOKING_CONFIRMATION_TYPE },
        ],
      },
    });
    await this.prisma.payments.updateMany({
      where: { invoice_id: invoiceId, receipt_url: { startsWith: '/portal/' } },
      data: { receipt_url: null },
    });
    await this.inquiryTasksService.reopenByName(inquiryId, RECEIPT_TASK);
    await this.inquiryTasksService.reopenByName(inquiryId, BOOKING_CONFIRMATION_TASK);
  }

  private depositInvoice(invoices: CloseoutInvoice[]): CloseoutInvoice | null {
    const picked = pickDepositInvoice(invoices.map((invoice) => ({
      id: invoice.id,
      status: invoice.status,
      dueDate: invoice.due_date,
      orderIndex: invoice.milestone?.order_index ?? null,
    })));
    if (!picked) return null;
    return invoices.find((invoice) => invoice.id === picked.id) ?? null;
  }

  private balancePosition(
    invoices: Array<{ id: number; status: string; amount: unknown; due_date: Date }>,
    depositId: number,
  ) {
    const rest = invoices.filter((invoice) => invoice.id !== depositId && invoice.status !== 'Paid');
    const dueDate = rest.reduce<Date | null>((earliest, invoice) => {
      if (!earliest || invoice.due_date.getTime() < earliest.getTime()) return invoice.due_date;
      return earliest;
    }, null);
    const amount = rest.reduce((sum, invoice) => sum + Number(invoice.amount), 0);
    return { amount, dueDate };
  }

  private async loadContext(inquiryId: number) {
    const inquiry = await this.prisma.inquiries.findUnique({
      where: { id: inquiryId },
      select: {
        id: true,
        status: true,
        wedding_date: true,
        contact_id: true,
        contact: { select: { first_name: true, brand_id: true } },
        selected_package: { select: { name: true, currency: true } },
        project: {
          select: {
            id: true,
            wedding_date: true,
            portal_token: true,
            source_package: { select: { name: true } },
          },
        },
      },
    });
    if (!inquiry) throw new NotFoundException(`Inquiry ${inquiryId} not found`);

    const [invoices, brand] = await Promise.all([
      this.prisma.invoices.findMany({
        where: { inquiry_id: inquiryId, status: { notIn: ['Cancelled', 'Voided'] } },
        include: {
          payments: true,
          milestone: { select: { order_index: true } },
        },
        orderBy: { due_date: 'asc' },
      }),
      inquiry.contact.brand_id
        ? this.prisma.brands.findUnique({
          where: { id: inquiry.contact.brand_id },
          select: { name: true, display_name: true, currency: true },
        })
        : Promise.resolve(null),
    ]);

    return { inquiry, invoices, brand, project: inquiry.project };
  }

  private async saveMessage(contactId: number, projectId: number | null, type: string, notes: string) {
    const existing = await this.prisma.communications_log.findFirst({
      where: { contact_id: contactId, type },
      orderBy: { id: 'desc' },
    });
    if (existing) {
      return this.prisma.communications_log.update({
        where: { id: existing.id },
        data: { notes, project_id: projectId, communication_date: new Date() },
      });
    }
    return this.prisma.communications_log.create({
      data: {
        contact_id: contactId,
        project_id: projectId,
        type,
        notes,
        communication_date: new Date(),
      },
    });
  }
}

function brandLabel(brand: { display_name: string | null; name: string } | null): string {
  return brand?.display_name?.trim() || brand?.name?.trim() || 'your studio';
}

function latestPayment<T extends { id: number; payment_date: Date | null }>(payments: T[]): T | null {
  if (payments.length === 0) return null;
  return [...payments].sort((a, b) => {
    const left = a.payment_date?.getTime() ?? 0;
    const right = b.payment_date?.getTime() ?? 0;
    return right - left || b.id - a.id;
  })[0];
}
