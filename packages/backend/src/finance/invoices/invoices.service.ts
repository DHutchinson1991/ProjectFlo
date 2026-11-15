import { Injectable, Inject, NotFoundException, BadRequestException, Logger, forwardRef } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../platform/prisma/prisma.service';
import type { InquiryTasksService } from '../../workflow/tasks/inquiry/services/inquiry-tasks.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { UpdateInvoiceDto } from './dto/update-invoice.dto';
import { RecordPaymentDto } from './dto/record-payment.dto';
import { computeItemsTotal, roundMoney } from '../shared/pricing.utils';
import { prorateToTarget } from './prorate-to-target';
import {
  invoiceCategoryLines,
  pickDepositInvoice,
  planMilestoneRepair,
  type ScheduleRuleShare,
} from './deposit-schedule';
import { BookingCloseoutService } from './booking-closeout.service';
import { NotificationsService } from '../../platform/notifications/notifications.service';
import { MailService } from '../../platform/auth/mail.service';

const DEPOSIT_TASK = 'Confirm Deposit Received';

const INVOICE_INCLUDE = {
  items: true,
  payments: true,
  quote: { select: { id: true, quote_number: true, title: true, total_amount: true, currency: true } },
  milestone: { select: { id: true, label: true, amount: true, due_date: true, status: true, order_index: true } },
  inquiry: {
    select: {
      id: true,
      contact: {
        select: { first_name: true, last_name: true, email: true, phone_number: true },
      },
    },
  },
  brand: {
    select: {
      id: true, name: true, display_name: true, email: true, phone: true,
      address_line1: true, address_line2: true, city: true, state: true,
      country: true, postal_code: true, logo_url: true, currency: true,
      tax_number: true, bank_name: true, bank_account_name: true,
      bank_sort_code: true, bank_account_number: true,
      default_payment_method: true,
    },
  },
} as const;

@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => require('../../workflow/tasks/inquiry/services/inquiry-tasks.service').InquiryTasksService))
    private inquiryTasksService: InquiryTasksService,
    private bookingCloseout: BookingCloseoutService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
  ) { }

  async create(inquiryId: number, createInvoiceDto: CreateInvoiceDto, brandId?: number) {
    const subtotal = computeItemsTotal(createInvoiceDto.items);
    const taxRate = createInvoiceDto.tax_rate ?? 0;
    const taxAmount = subtotal * (taxRate / 100);
    const totalAmount = subtotal + taxAmount;

    return await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoices.create({
        data: {
          inquiry_id: inquiryId,
          brand_id: brandId ?? null,
          project_id: createInvoiceDto.project_id || null,
          quote_id: createInvoiceDto.quote_id || null,
          proposal_id: createInvoiceDto.proposal_id || null,
          milestone_id: createInvoiceDto.milestone_id || null,
          invoice_number: createInvoiceDto.invoice_number,
          title: createInvoiceDto.title || null,
          issue_date: new Date(createInvoiceDto.issue_date),
          due_date: new Date(createInvoiceDto.due_date),
          subtotal,
          tax_rate: taxRate,
          amount: totalAmount,
          currency: createInvoiceDto.currency || 'USD',
          notes: createInvoiceDto.notes || null,
          terms: createInvoiceDto.terms || null,
          payment_method: createInvoiceDto.payment_method || null,
          status: createInvoiceDto.status || 'Draft',
        },
      });

      await Promise.all(
        createInvoiceDto.items.map(item =>
          tx.invoice_items.create({
            data: {
              invoice_id: invoice.id,
              description: item.description,
              category: item.category || null,
              quantity: item.quantity,
              unit_price: item.unit_price,
            },
          })
        )
      );

      return tx.invoices.findUnique({ where: { id: invoice.id }, include: INVOICE_INCLUDE });
    });
  }

  async findAll(inquiryId: number) {
    return await this.prisma.invoices.findMany({
      where: { inquiry_id: inquiryId },
      include: INVOICE_INCLUDE,
      orderBy: { due_date: 'asc' },
    });
  }

  async findOne(inquiryId: number, id: number) {
    const invoice = await this.prisma.invoices.findFirst({
      where: { id, inquiry_id: inquiryId },
      include: INVOICE_INCLUDE,
    });
    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${id} not found for inquiry ${inquiryId}`);
    }
    return invoice;
  }

  async update(inquiryId: number, id: number, updateInvoiceDto: UpdateInvoiceDto) {
    await this.findOne(inquiryId, id);

    return await this.prisma.$transaction(async (tx) => {
      let subtotal: number | undefined;

      if (updateInvoiceDto.items) {
        const normalizedItems = updateInvoiceDto.items.map((item) => ({
          ...item,
          quantity: item.quantity ?? 1,
          unit_price: item.unit_price ?? 0,
        }));
        subtotal = computeItemsTotal(normalizedItems);

        await tx.invoice_items.deleteMany({ where: { invoice_id: id } });
        await Promise.all(
          normalizedItems.map(item =>
            tx.invoice_items.create({
              data: {
                invoice_id: id,
                description: item.description || '',
                category: item.category || null,
                quantity: item.quantity,
                unit_price: item.unit_price,
              },
            })
          )
        );
      }

      const taxRate = updateInvoiceDto.tax_rate;
      let totalAmount: number | undefined;
      if (subtotal !== undefined) {
        const rate = taxRate ?? 0;
        totalAmount = subtotal + subtotal * (rate / 100);
      }

      const updateData: Record<string, unknown> = {};
      if (updateInvoiceDto.invoice_number) updateData.invoice_number = updateInvoiceDto.invoice_number;
      if (updateInvoiceDto.title !== undefined) updateData.title = updateInvoiceDto.title;
      if (updateInvoiceDto.issue_date) updateData.issue_date = new Date(updateInvoiceDto.issue_date);
      if (updateInvoiceDto.due_date) updateData.due_date = new Date(updateInvoiceDto.due_date);
      if (updateInvoiceDto.status) updateData.status = updateInvoiceDto.status;
      if (updateInvoiceDto.project_id !== undefined) updateData.project_id = updateInvoiceDto.project_id;
      if (taxRate !== undefined) updateData.tax_rate = taxRate;
      if (updateInvoiceDto.currency) updateData.currency = updateInvoiceDto.currency;
      if (updateInvoiceDto.notes !== undefined) updateData.notes = updateInvoiceDto.notes;
      if (updateInvoiceDto.terms !== undefined) updateData.terms = updateInvoiceDto.terms;
      if (updateInvoiceDto.payment_method !== undefined) updateData.payment_method = updateInvoiceDto.payment_method;
      if (subtotal !== undefined) updateData.subtotal = subtotal;
      if (totalAmount !== undefined) updateData.amount = totalAmount;

      return await tx.invoices.update({
        where: { id },
        data: updateData,
        include: INVOICE_INCLUDE,
      });
    });
  }

  async remove(inquiryId: number, id: number) {
    await this.findOne(inquiryId, id);
    return await this.prisma.invoices.delete({ where: { id } });
  }

  async recordPayment(inquiryId: number, invoiceId: number, dto: RecordPaymentDto) {
    const invoice = await this.findOne(inquiryId, invoiceId);

    const total = Number(invoice.amount);
    const alreadyPaid = Number(invoice.amount_paid ?? 0);
    const remaining = total - alreadyPaid;

    if (dto.amount > remaining + 0.01) {
      throw new BadRequestException(
        `Payment amount (${dto.amount}) exceeds remaining balance (${remaining.toFixed(2)})`,
      );
    }

    const newAmountPaid = alreadyPaid + dto.amount;
    const fullyPaid = newAmountPaid >= total - 0.01;

    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.payments.create({
        data: {
          invoice_id: invoiceId,
          amount: dto.amount,
          payment_method: dto.payment_method || 'Bank Transfer',
          transaction_id: dto.transaction_id || null,
          payment_date: dto.payment_date ? new Date(dto.payment_date) : new Date(),
        },
      });

      await tx.invoices.update({
        where: { id: invoiceId },
        data: {
          amount_paid: newAmountPaid,
          status: fullyPaid ? 'Paid' : 'Partially Paid',
        },
      });

      await this.syncMilestoneStatus(tx, inquiryId, invoice.milestone_id, fullyPaid);

      this.logger.log(
        `Manual payment recorded: invoice=${invoice.invoice_number} amount=${dto.amount} method=${dto.payment_method || 'Bank Transfer'} status=${fullyPaid ? 'Paid' : 'Partially Paid'}`,
      );

      return tx.invoices.findUnique({ where: { id: invoiceId }, include: INVOICE_INCLUDE });
    });

    await this.syncDepositTask(inquiryId, invoiceId, fullyPaid);
    await this.notifications.notifyInquiry(inquiryId, (name) => ({
      message: `Payment recorded for ${name}`,
      linkUrl: `/inquiries/${inquiryId}`,
    }));
    return saved;
  }

  /**
   * Card checkout uses the same milestone and deposit-task updates as a manual payment.
   * A repeated webhook for the same Checkout session is ignored.
   */
  async recordGatewayPayment(input: {
    invoiceId: number;
    amount: number;
    transactionId: string | null;
    stripeCheckoutSessionId: string | null;
    stripePaymentIntentId: string | null;
    receiptUrl?: string;
    cardBrand?: string;
    cardLast4?: string;
    payerEmail?: string;
    currency?: string;
  }) {
    if (input.stripeCheckoutSessionId) {
      const existing = await this.prisma.payments.findFirst({
        where: { stripe_checkout_session_id: input.stripeCheckoutSessionId },
        select: { id: true },
      });
      if (existing) return;
    }

    const invoice = await this.prisma.invoices.findUnique({ where: { id: input.invoiceId } });
    if (!invoice) return;

    const total = Number(invoice.amount);
    const alreadyPaid = Number(invoice.amount_paid ?? 0);
    const newAmountPaid = alreadyPaid + input.amount;
    const fullyPaid = newAmountPaid >= total - 0.01;

    await this.prisma.$transaction(async (tx) => {
      await tx.payments.create({
        data: {
          invoice_id: input.invoiceId,
          amount: input.amount,
          payment_method: 'Stripe',
          transaction_id: input.transactionId,
          stripe_checkout_session_id: input.stripeCheckoutSessionId,
          stripe_payment_intent_id: input.stripePaymentIntentId,
          payment_date: new Date(),
          receipt_url: input.receiptUrl,
          card_brand: input.cardBrand,
          card_last4: input.cardLast4,
          payer_email: input.payerEmail,
          currency: input.currency?.toUpperCase(),
        },
      });

      await tx.invoices.update({
        where: { id: input.invoiceId },
        data: {
          amount_paid: newAmountPaid,
          status: fullyPaid ? 'Paid' : 'Partially Paid',
        },
      });

      await this.syncMilestoneStatus(tx, invoice.inquiry_id, invoice.milestone_id, fullyPaid);
    });

    await this.syncDepositTask(invoice.inquiry_id, input.invoiceId, fullyPaid);
    await this.notifications.notifyInquiry(invoice.inquiry_id, (name) => ({
      message: `Payment recorded for ${name}`,
      linkUrl: `/inquiries/${invoice.inquiry_id}`,
    }));
    this.logger.log(
      `Stripe payment recorded: invoice=${invoice.invoice_number} amount=${input.amount} status=${fullyPaid ? 'Paid' : 'Partially Paid'}`,
    );
  }

  async voidPayment(inquiryId: number, invoiceId: number, paymentId: number) {
    const invoice = await this.findOne(inquiryId, invoiceId);

    const payment = invoice.payments?.find((p) => p.id === paymentId);
    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found on invoice ${invoiceId}`);
    }

    const newAmountPaid = Math.max(0, Number(invoice.amount_paid ?? 0) - Number(payment.amount));
    const total = Number(invoice.amount);
    const fullyPaid = newAmountPaid >= total - 0.01;
    const newStatus = newAmountPaid <= 0.01 ? 'Sent' : fullyPaid ? 'Paid' : 'Partially Paid';

    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.payments.delete({ where: { id: paymentId } });

      await tx.invoices.update({
        where: { id: invoiceId },
        data: { amount_paid: newAmountPaid, status: newStatus },
      });

      await this.syncMilestoneStatus(tx, inquiryId, invoice.milestone_id, fullyPaid);

      this.logger.log(
        `Payment voided: invoice=${invoice.invoice_number} paymentId=${paymentId} amount=${payment.amount} newStatus=${newStatus}`,
      );

      return tx.invoices.findUnique({ where: { id: invoiceId }, include: INVOICE_INCLUDE });
    });

    await this.syncDepositTask(inquiryId, invoiceId, fullyPaid);
    if (!fullyPaid) {
      await this.bookingCloseout.withdrawIfDepositUnpaid(inquiryId, invoiceId);
    }
    return saved;
  }

  /**
   * Rewrite unpaid invoices so they add up to the accepted quote.
   * A paid invoice, or one that already has a payment, is left alone.
   * Due dates follow the schedule rules when they line up with the milestones.
   */
  async repairUnpaidInvoices(inquiryId: number) {
    const quote = await this.quoteForInvoicing(inquiryId);
    if (!quote || quote.payment_milestones.length === 0) {
      return { updated: 0, reason: quote ? 'no milestones' : 'no quote' };
    }

    const [project, inquiry, estimate] = await Promise.all([
      this.prisma.projects.findFirst({
        where: { inquiry_id: inquiryId, archived_at: null },
        select: { id: true, booking_date: true, wedding_date: true, created_at: true },
      }),
      this.prisma.inquiries.findUnique({
        where: { id: inquiryId },
        select: { wedding_date: true },
      }),
      this.prisma.estimates.findFirst({
        where: { inquiry_id: inquiryId, status: 'Accepted' },
        orderBy: { id: 'desc' },
        include: {
          payment_milestones: true,
          schedule_template: { include: { rules: { orderBy: { order_index: 'asc' } } } },
        },
      }),
    ]);

    const weddingDate = project?.wedding_date ?? inquiry?.wedding_date;
    const bookingDate = project?.booking_date ?? project?.created_at ?? new Date();
    const rules = this.scheduleRules(quote.schedule_template?.rules, estimate?.schedule_template?.rules);
    const needsEvent = rules.some((rule) => rule.triggerType === 'BEFORE_EVENT' || rule.triggerType === 'AFTER_EVENT');
    if (needsEvent && !weddingDate) return { updated: 0, reason: 'missing wedding date' };

    const milestones = [...quote.payment_milestones].sort((a, b) => a.order_index - b.order_index);
    const taxRate = quote.tax_rate ? Number(quote.tax_rate) : 0;
    const quoteSubtotal = Number(quote.total_amount);
    const quoteTotal = roundMoney(quoteSubtotal * (1 + taxRate / 100));
    const planned = planMilestoneRepair({
      quoteTotal,
      quoteSubtotal,
      bookingDate,
      eventDate: weddingDate ?? bookingDate,
      milestones: milestones.map((milestone) => ({
        orderIndex: milestone.order_index,
        amount: Number(milestone.amount),
        dueDate: milestone.due_date,
        label: milestone.label,
      })),
      rules,
    });

    const invoices = await this.prisma.invoices.findMany({
      where: { inquiry_id: inquiryId },
      include: { payments: { select: { id: true } } },
    });

    let updated = 0;
    await this.prisma.$transaction(async (tx) => {
      for (let index = 0; index < milestones.length; index += 1) {
        const milestone = milestones[index];
        const share = planned[index];
        const invoice = invoices.find((row) => row.milestone_id === milestone.id);
        const locked = !!invoice && (
          invoice.status === 'Paid'
          || invoice.payments.length > 0
          || Number(invoice.amount_paid ?? 0) > 0.01
        );
        if (locked) continue;

        await tx.quote_payment_milestones.update({
          where: { id: milestone.id },
          data: { amount: share.amount, due_date: share.dueDate },
        });

        const estimateMilestone = estimate?.payment_milestones.find(
          (row) => row.order_index === milestone.order_index,
        );
        if (estimateMilestone) {
          await tx.estimate_payment_milestones.update({
            where: { id: estimateMilestone.id },
            data: { amount: share.amount, due_date: share.dueDate },
          });
        }

        if (!invoice || invoice.status === 'Cancelled' || invoice.status === 'Voided') continue;

        const lines = invoiceCategoryLines(
          quote.items.map((item) => ({
            category: item.category,
            quantity: Number(item.quantity),
            unit_price: Number(item.unit_price),
          })),
          quoteSubtotal,
          share.subtotal,
          milestone.label,
        );

        await tx.invoices.update({
          where: { id: invoice.id },
          data: {
            project_id: invoice.project_id ?? project?.id ?? null,
            amount: share.amount,
            subtotal: share.subtotal,
            due_date: share.dueDate,
            title: milestone.label,
            // Booking publishes drafts. These were still hidden from the couple.
            status: invoice.status === 'Draft' && project ? 'Sent' : invoice.status,
          },
        });
        await tx.invoice_items.deleteMany({ where: { invoice_id: invoice.id } });
        await tx.invoice_items.createMany({
          data: lines.map((line) => ({
            invoice_id: invoice.id,
            description: line.description,
            category: line.category,
            quantity: line.quantity,
            unit_price: line.unit_price,
          })),
        });
        updated += 1;
      }
    });

    this.logger.log(`Repaired ${updated} unpaid invoice(s) for inquiry ${inquiryId}`);
    return { updated };
  }

  private async syncMilestoneStatus(
    tx: Prisma.TransactionClient,
    inquiryId: number,
    milestoneId: number | null,
    fullyPaid: boolean,
  ) {
    if (!milestoneId) return;
    const milestone = await tx.quote_payment_milestones.findUnique({
      where: { id: milestoneId },
      select: { id: true, order_index: true },
    });
    if (!milestone) return;

    const status = fullyPaid ? 'PAID' : 'PENDING';
    await tx.quote_payment_milestones.update({
      where: { id: milestone.id },
      data: { status },
    });

    const estimate = await tx.estimates.findFirst({
      where: { inquiry_id: inquiryId, status: 'Accepted' },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    if (!estimate) return;

    await tx.estimate_payment_milestones.updateMany({
      where: { estimate_id: estimate.id, order_index: milestone.order_index },
      data: { status },
    });
  }

  private async syncDepositTask(inquiryId: number, invoiceId: number, fullyPaid: boolean) {
    const invoices = await this.prisma.invoices.findMany({
      where: { inquiry_id: inquiryId, status: { notIn: ['Cancelled', 'Voided'] } },
      select: {
        id: true,
        status: true,
        due_date: true,
        milestone: { select: { order_index: true } },
      },
    });
    const deposit = pickDepositInvoice(invoices.map((row) => ({
      id: row.id,
      status: row.status,
      dueDate: row.due_date,
      orderIndex: row.milestone?.order_index ?? null,
    })));
    if (!deposit || deposit.id !== invoiceId) return;

    if (fullyPaid) {
      await this.inquiryTasksService.autoCompleteByName(inquiryId, DEPOSIT_TASK, undefined, true);
      return;
    }
    await this.inquiryTasksService.reopenByName(inquiryId, DEPOSIT_TASK);
  }

  private scheduleRules(
    quoteRules: Array<{ amount_type: string; amount_value: { toString(): string }; trigger_type: string; trigger_days: number | null; order_index: number }> | undefined,
    estimateRules: Array<{ amount_type: string; amount_value: { toString(): string }; trigger_type: string; trigger_days: number | null; order_index: number }> | undefined,
  ): ScheduleRuleShare[] {
    const source = quoteRules && quoteRules.length > 0 ? quoteRules : estimateRules ?? [];
    return source.map((rule) => ({
      amountType: rule.amount_type,
      amountValue: Number(rule.amount_value),
      triggerType: rule.trigger_type,
      triggerDays: rule.trigger_days,
      orderIndex: rule.order_index,
    }));
  }

  /** Primary quote, otherwise the accepted quote, otherwise the latest quote. */
  private async quoteForInvoicing(inquiryId: number) {
    const include = {
      items: { orderBy: { id: 'asc' as const } },
      payment_milestones: { orderBy: { order_index: 'asc' as const } },
      schedule_template: { include: { rules: { orderBy: { order_index: 'asc' as const } } } },
    };
    const primary = await this.prisma.quotes.findFirst({
      where: { inquiry_id: inquiryId, is_primary: true },
      include,
    });
    if (primary) return primary;
    const accepted = await this.prisma.quotes.findFirst({
      where: { inquiry_id: inquiryId, status: 'Accepted' },
      orderBy: { id: 'desc' },
      include,
    });
    if (accepted) return accepted;
    return this.prisma.quotes.findFirst({
      where: { inquiry_id: inquiryId },
      orderBy: { id: 'desc' },
      include,
    });
  }

  /**
   * Auto-generate invoices from quote payment milestones.
   * Called when a proposal is created (quote auto-created from estimate).
   * Creates one invoice per payment milestone, linked to the quote and milestone.
   */
  async autoGenerateFromQuoteMilestones(inquiryId: number, brandId: number): Promise<void> {
    // Delete existing draft invoices that are NOT linked to a milestone so we
    // can recreate them.  Draft invoices linked to a milestone are also deleted
    // because we will recreate them below if needed.
    const deleted = await this.prisma.invoices.deleteMany({
      where: { inquiry_id: inquiryId, status: 'Draft' },
    });
    if (deleted.count > 0) {
      this.logger.log(`Deleted ${deleted.count} draft invoice(s) for inquiry ${inquiryId} before regeneration`);
    }

    // Collect milestone IDs that already have a non-draft invoice so we skip them
    const existingInvoices = await this.prisma.invoices.findMany({
      where: { inquiry_id: inquiryId, status: { not: 'Draft' } },
      select: { milestone_id: true },
    });
    const coveredMilestoneIds = new Set(
      existingInvoices.map(i => i.milestone_id).filter(Boolean),
    );

    // Get the primary quote with milestones and items
    const primaryQuote = await this.quoteForInvoicing(inquiryId);

    if (!primaryQuote) {
      this.logger.warn(`No primary quote for inquiry ${inquiryId}, cannot auto-generate invoices`);
      return;
    }

    // Get brand for invoice branding
    const brand = await this.prisma.brands.findUnique({
      where: { id: brandId },
      select: {
        currency: true, default_payment_method: true,
        default_tax_rate: true, payment_terms_days: true,
      },
    });

    const project = await this.prisma.projects.findFirst({
      where: { inquiry_id: inquiryId, archived_at: null },
      select: { id: true },
    });
    const projectId = project?.id ?? null;

    const currency = primaryQuote.currency || brand?.currency || 'USD';
    const taxRate = primaryQuote.tax_rate ? Number(primaryQuote.tax_rate) : (brand?.default_tax_rate ? Number(brand.default_tax_rate) : 0);
    const paymentMethod = brand?.default_payment_method || 'Bank Transfer';
    const quoteSubtotal = Number(primaryQuote.total_amount); // pre-tax
    const quoteTotalWithTax = roundMoney(quoteSubtotal * (1 + taxRate / 100)); // post-tax — what client owes

    if (primaryQuote.payment_milestones.length > 0) {
      // Recalculate milestone amounts proportionally from the current quote total.
      // Stored milestone amounts may be stale if the quote items changed after
      // the payment schedule was applied.
      const storedMilestoneSum = primaryQuote.payment_milestones.reduce(
        (s, m) => s + Number(m.amount), 0,
      );

      // Create one invoice per milestone (skip milestones that already have a non-draft invoice)
      for (const milestone of primaryQuote.payment_milestones) {
        if (coveredMilestoneIds.has(milestone.id)) {
          this.logger.log(`Milestone "${milestone.label}" already has a non-draft invoice, skipping`);
          continue;
        }
        const proportion = storedMilestoneSum > 0
          ? Number(milestone.amount) / storedMilestoneSum
          : 1 / primaryQuote.payment_milestones.length;
        const milestoneTotal = roundMoney(quoteTotalWithTax * proportion); // post-tax invoice amount
        const milestoneSubtotal = roundMoney(quoteSubtotal * proportion); // pre-tax subtotal
        const invoiceNumber = `INV-${inquiryId}-${milestone.order_index + 1}`;

        // Aggregate quote items by category, then pro-rate per milestone.
        // This produces one invoice line per category (e.g. "Planning", "Equipment")
        // instead of fractional copies of every individual line item.
        const catTotals: Record<string, number> = {};
        for (const item of primaryQuote.items) {
          const cat = item.category || 'Services';
          catTotals[cat] = (catTotals[cat] ?? 0) + Number(item.quantity) * Number(item.unit_price);
        }
        const categories = Object.entries(catTotals);
        const unitPrices = prorateToTarget(
          categories.map(([, total]) => total * proportion),
          milestoneSubtotal,
        );
        const items = categories.map(([cat], index) => ({
          description: cat,
          category: cat,
          quantity: 1,
          unit_price: unitPrices[index],
        }));

        await this.prisma.invoices.create({
          data: {
            inquiry_id: inquiryId,
            project_id: projectId,
            brand_id: brandId,
            quote_id: primaryQuote.id,
            milestone_id: milestone.id,
            invoice_number: invoiceNumber,
            title: milestone.label,
            issue_date: new Date(),
            due_date: milestone.due_date,
            subtotal: milestoneSubtotal,
            tax_rate: taxRate,
            amount: milestoneTotal,
            currency,
            payment_method: paymentMethod,
            terms: primaryQuote.terms || null,
            notes: milestone.notes || null,
            status: 'Draft',
            items: {
              create: items.length > 0 ? items.map(it => ({
                description: it.description,
                category: it.category,
                quantity: it.quantity,
                unit_price: it.unit_price,
              })) : [{
                description: milestone.label,
                quantity: 1,
                unit_price: milestoneSubtotal,
              }],
            },
          },
        });

        this.logger.log(`Created invoice ${invoiceNumber} for milestone "${milestone.label}" (${milestoneTotal} ${currency})`);
      }
    } else {
      // No milestones — create single invoice for the total.
      // Skip if a non-draft invoice already exists for this inquiry.
      if (existingInvoices.length > 0) {
        this.logger.log(`Non-draft invoice already exists for inquiry ${inquiryId}, skipping single-invoice generation`);
        return;
      }
      const now = new Date();
      const paymentDays = brand?.payment_terms_days ?? 30;
      const dueDate = new Date(now.getTime() + paymentDays * 24 * 60 * 60 * 1000);
      const subtotal = quoteSubtotal;
      const totalAmount = quoteTotalWithTax;

      await this.prisma.invoices.create({
        data: {
          inquiry_id: inquiryId,
          project_id: projectId,
          brand_id: brandId,
          quote_id: primaryQuote.id,
          invoice_number: `INV-${inquiryId}-1`,
          title: primaryQuote.title || 'Invoice',
          issue_date: now,
          due_date: dueDate,
          subtotal,
          tax_rate: taxRate,
          amount: totalAmount,
          currency,
          payment_method: paymentMethod,
          terms: primaryQuote.terms || null,
          status: 'Draft',
          items: {
            create: primaryQuote.items.map(item => ({
              description: item.description,
              category: item.category || null,
              quantity: Number(item.quantity),
              unit_price: Number(item.unit_price),
            })),
          },
        },
      });

      this.logger.log(`Created single invoice for inquiry ${inquiryId} (${totalAmount} ${currency})`);
    }
  }

  /**
   * @deprecated Use autoGenerateFromQuoteMilestones instead.
   * Kept as a thin redirect for any remaining callers.
   */
  /**
   * Issue the invoice and ask the mailer to deliver it.
   * Status Sent means the invoice is issued. Email timestamps record the provider result.
   */
  async sendByEmail(inquiryId: number, id: number) {
    const invoice = await this.findOne(inquiryId, id);
    const to = invoice.inquiry?.contact?.email;
    if (!to) throw new BadRequestException('This inquiry has no email address.');

    const attemptedAt = new Date();
    const result = await this.mail.send({
      to,
      subject: `Invoice ${invoice.invoice_number}`,
      text: `${invoice.title || 'Invoice'} ${invoice.invoice_number} is ready. Amount ${invoice.amount}.`,
    });

    return this.prisma.invoices.update({
      where: { id },
      data: {
        status: invoice.status === 'Draft' ? 'Sent' : invoice.status,
        email_attempted_at: attemptedAt,
        email_accepted_at: result.delivered ? attemptedAt : invoice.email_accepted_at,
      },
      include: INVOICE_INCLUDE,
    });
  }

  async autoGenerateDepositInvoice(inquiryId: number): Promise<void> {
    // Resolve brandId from the inquiry's contact
    const inquiry = await this.prisma.inquiries.findUnique({
      where: { id: inquiryId },
      select: { contact: { select: { brand_id: true } } },
    });
    const brandId = inquiry?.contact?.brand_id;
    if (!brandId) {
      this.logger.warn(`Cannot auto-generate invoices for inquiry ${inquiryId}: no brand_id on contact`);
      return;
    }
    await this.autoGenerateFromQuoteMilestones(inquiryId, brandId);
    await this.inquiryTasksService.autoCompleteByName(inquiryId, 'Raise Deposit Invoice');
  }
}
