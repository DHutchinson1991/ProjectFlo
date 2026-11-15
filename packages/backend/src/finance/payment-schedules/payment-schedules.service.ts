import { Injectable, NotFoundException, BadRequestException, ConflictException, Logger, Inject, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { Decimal } from '@prisma/client/runtime/library';
import { roundMoney } from '../shared/pricing.utils';
import { allocatePercentAmounts } from '@projectflo/shared';
import { resolveAgreedDueDate } from '../shared/agreed-payment-terms';

import { CreatePaymentScheduleTemplateDto } from './dto/create-payment-schedule-template.dto';
import { UpdatePaymentScheduleTemplateDto } from './dto/update-payment-schedule-template.dto';
import { ApplyScheduleToEstimateDto } from './dto/apply-schedule-to-estimate.dto';
import { ApplyScheduleToQuoteDto } from './dto/apply-schedule-to-quote.dto';
import type { InvoicesService } from '../invoices/invoices.service';

@Injectable()
export class PaymentSchedulesService {
  private readonly logger = new Logger(PaymentSchedulesService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => require('../invoices/invoices.service').InvoicesService))
    private invoicesService: InvoicesService,
  ) {}

  // ── Templates CRUD ─────────────────────────────────────────────────────────

  async findAllTemplates(brandId: number) {
    return this.prisma.payment_schedule_templates.findMany({
      where: { brand_id: brandId, is_active: true },
      include: { rules: { orderBy: { order_index: 'asc' } } },
      orderBy: [{ is_default: 'desc' }, { name: 'asc' }],
    });
  }

  async findOneTemplate(brandId: number, id: number) {
    const template = await this.prisma.payment_schedule_templates.findFirst({
      where: { id, brand_id: brandId },
      include: { rules: { orderBy: { order_index: 'asc' } } },
    });
    if (!template) throw new NotFoundException(`Payment schedule template ${id} not found`);
    return template;
  }

  async createTemplate(dto: CreatePaymentScheduleTemplateDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // If this is being set as default, unset others
        if (dto.is_default) {
          await tx.payment_schedule_templates.updateMany({
            where: { brand_id: dto.brand_id, is_default: true },
            data: { is_default: false },
          });
        }

        return tx.payment_schedule_templates.create({
          data: {
            brand_id: dto.brand_id,
            name: dto.name,
            description: dto.description,
            is_default: dto.is_default ?? false,
            rules: {
              create: (dto.rules ?? []).map((r, i) => ({
                label: r.label,
                amount_type: r.amount_type ?? 'PERCENT',
                amount_value: new Decimal(r.amount_value),
                trigger_type: r.trigger_type,
                trigger_days: r.trigger_days ?? null,
                order_index: r.order_index ?? i,
              })),
            },
          },
          include: { rules: { orderBy: { order_index: 'asc' } } },
        });
      });
    } catch (e: unknown) {
      if ((e as { code?: string })?.code === 'P2002') {
        throw new ConflictException(`A template named "${dto.name}" already exists for this brand`);
      }
      throw e;
    }
  }

  async updateTemplate(brandId: number, id: number, dto: UpdatePaymentScheduleTemplateDto) {
    await this.findOneTemplate(brandId, id); // 404 guard

    return this.prisma.$transaction(async (tx) => {
      if (dto.is_default) {
        await tx.payment_schedule_templates.updateMany({
          where: { brand_id: brandId, is_default: true, id: { not: id } },
          data: { is_default: false },
        });
      }

      // If rules are provided, replace all rules
      if (dto.rules !== undefined) {
        await tx.payment_schedule_rules.deleteMany({ where: { template_id: id } });
        await tx.payment_schedule_rules.createMany({
          data: dto.rules.map((r, i) => ({
            template_id: id,
            label: r.label,
            amount_type: r.amount_type,
            amount_value: new Decimal(r.amount_value),
            trigger_type: r.trigger_type,
            trigger_days: r.trigger_days ?? null,
            order_index: r.order_index ?? i,
          })),
        });
      }

      return tx.payment_schedule_templates.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.description !== undefined && { description: dto.description }),
          ...(dto.is_default !== undefined && { is_default: dto.is_default }),
          ...(dto.is_active !== undefined && { is_active: dto.is_active }),
        },
        include: { rules: { orderBy: { order_index: 'asc' } } },
      });
    });
  }

  async deleteTemplate(brandId: number, id: number) {
    await this.findOneTemplate(brandId, id);
    await this.prisma.payment_schedule_templates.update({
      where: { id },
      data: { is_active: false },
    });
    return { success: true };
  }

  // ── Shared milestone resolution ─────────────────────────────────────────────

  private resolveDueDate(triggerType: string, days: number, bookingDate: Date, eventDate: Date): Date {
    const booking = this.utcNoon(bookingDate);
    const event = this.utcNoon(eventDate);
    let due = booking;
    switch (triggerType) {
      case 'AFTER_BOOKING':
        due = this.addUtcDays(booking, days);
        break;
      case 'BEFORE_EVENT':
        due = this.addUtcDays(event, -days);
        break;
      case 'AFTER_EVENT':
        due = this.addUtcDays(event, days);
        break;
      default:
        due = booking;
    }
    // Keep the calculated date. A past date is a warning for the studio, not a silent rewrite to the booking day.
    return due;
  }

  private utcNoon(value: Date): Date {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(), 12, 0, 0));
  }

  private addUtcDays(value: Date, days: number): Date {
    const next = new Date(value);
    next.setUTCDate(next.getUTCDate() + days);
    return next;
  }

  private resolveRuleMilestones(
    rules: { label: string; amount_type: string; amount_value: Decimal | number; trigger_type: string; trigger_days: number | null; order_index: number }[],
    bookingDate: Date,
    eventDate: Date,
    total: number,
  ) {
    const pctSum = rules
      .filter(r => r.amount_type === 'PERCENT')
      .reduce((s, r) => s + Number(r.amount_value), 0);
    if (pctSum > 100) throw new BadRequestException('Template rules percentages exceed 100%');

    const percentAmounts = allocatePercentAmounts(
      total,
      rules.map((rule) => (rule.amount_type === 'PERCENT' ? Number(rule.amount_value) : 0)),
    );
    const percentOnly = rules.length > 0 && rules.every((rule) => rule.amount_type === 'PERCENT');

    return rules.map((rule, i) => {
      const amount = rule.amount_type === 'PERCENT'
        ? (percentOnly ? percentAmounts[i] : roundMoney((Number(rule.amount_value) / 100) * total))
        : Number(rule.amount_value);

      return {
        label: rule.label,
        amount: new Decimal(amount),
        due_date: this.resolveDueDate(rule.trigger_type, rule.trigger_days ?? 0, bookingDate, eventDate),
        status: 'PENDING',
        order_index: rule.order_index ?? i,
      };
    });
  }

  // ── Apply template to an estimate → create resolved milestones ─────────────

  async applyToEstimate(estimateId: number, dto: ApplyScheduleToEstimateDto) {
    const template = await this.prisma.payment_schedule_templates.findUnique({
      where: { id: dto.template_id },
      include: { rules: { orderBy: { order_index: 'asc' } } },
    });
    if (!template) throw new NotFoundException(`Template ${dto.template_id} not found`);

    const milestones = this.resolveRuleMilestones(
      template.rules, new Date(dto.booking_date), new Date(dto.event_date), dto.total_amount,
    ).map(m => ({ ...m, estimate_id: estimateId }));

    const deposit = milestones[0]?.amount ?? null;
    await this.prisma.$transaction(async (tx) => {
      await tx.estimate_payment_milestones.deleteMany({ where: { estimate_id: estimateId } });
      await tx.estimate_payment_milestones.createMany({ data: milestones });
      await tx.estimates.update({
        where: { id: estimateId },
        data: {
          schedule_template_id: dto.template_id,
          deposit_required: deposit,
        },
      });
    });

    const result = await this.getMilestonesForEstimate(estimateId);

    // Propagate milestone changes to quote + regenerate draft invoices
    await this.regenerateInvoicesFromEstimate(estimateId);

    return result;
  }

  /**
   * After estimate milestones change, propagate to any existing quote
   * and regenerate draft invoices.
   */
  private async regenerateInvoicesFromEstimate(estimateId: number) {
    const estimate = await this.prisma.estimates.findUnique({
      where: { id: estimateId },
      select: {
        inquiry_id: true,
        inquiry: { select: { contact: { select: { brand_id: true } } } },
      },
    });
    if (!estimate?.inquiry?.contact?.brand_id) return;

    // Also sync milestones to the primary quote if one exists
    const quote = await this.quoteForInquiry(estimate.inquiry_id);
    if (quote) {
      const freshMilestones = await this.getMilestonesForEstimate(estimateId);
      await this.prisma.$transaction(async (tx) => {
        await tx.quote_payment_milestones.deleteMany({ where: { quote_id: quote.id } });
        if (freshMilestones.length > 0) {
          await tx.quote_payment_milestones.createMany({
            data: freshMilestones.map(m => ({
              quote_id: quote.id,
              label: m.label,
              amount: m.amount,
              due_date: m.due_date,
              status: m.status,
              notes: m.notes,
              order_index: m.order_index,
            })),
          });
        }
        await tx.quotes.update({
          where: { id: quote.id },
          data: { deposit_required: freshMilestones[0]?.amount ?? null },
        });
      });
      this.logger.log(`Synced ${freshMilestones.length} milestones from estimate to quote ${quote.id}`);
    }

    try {
      await this.invoicesService.autoGenerateFromQuoteMilestones(
        estimate.inquiry_id,
        estimate.inquiry.contact.brand_id,
      );
    } catch (err) {
      this.logger.error(`Failed to regenerate invoices after estimate milestone change: ${err instanceof Error ? err.message : err}`);
    }
  }

  /** Primary quote, otherwise the accepted quote, otherwise the latest quote. */
  private async quoteForInquiry(inquiryId: number) {
    const primary = await this.prisma.quotes.findFirst({
      where: { inquiry_id: inquiryId, is_primary: true },
    });
    if (primary) return primary;
    const accepted = await this.prisma.quotes.findFirst({
      where: { inquiry_id: inquiryId, status: 'Accepted' },
      orderBy: { id: 'desc' },
    });
    if (accepted) {
      await this.prisma.quotes.update({ where: { id: accepted.id }, data: { is_primary: true } });
      return accepted;
    }
    return this.prisma.quotes.findFirst({
      where: { inquiry_id: inquiryId },
      orderBy: { id: 'desc' },
    });
  }

  async getMilestonesForEstimate(estimateId: number) {
    return this.prisma.estimate_payment_milestones.findMany({
      where: { estimate_id: estimateId },
      orderBy: { order_index: 'asc' },
    });
  }

  /**
   * Store a studio-agreed due date on an unsigned booking.
   * Signed contracts are not updated, and their milestones are left as stored.
   */
  async agreeMilestoneDueDate(milestoneId: number, dueDate: string) {
    const milestone = await this.prisma.estimate_payment_milestones.findUnique({
      where: { id: milestoneId },
      include: { estimate: { select: { inquiry_id: true } } },
    });
    if (!milestone?.estimate) throw new NotFoundException('Payment milestone not found');

    const signed = await this.prisma.contracts.count({
      where: { inquiry_id: milestone.estimate.inquiry_id, status: 'Signed' },
    });
    let agreed: { dueDate: string };
    try {
      agreed = resolveAgreedDueDate({
        signed: signed > 0,
        dueDate,
        today: new Date().toISOString().slice(0, 10),
      });
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Choose a due date');
    }

    const stored = new Date(`${agreed.dueDate}T12:00:00.000Z`);
    const updated = await this.prisma.estimate_payment_milestones.update({
      where: { id: milestoneId },
      data: { due_date: stored },
    });
    const estimateMilestones = await this.prisma.estimate_payment_milestones.findMany({
      where: { estimate_id: milestone.estimate_id },
      orderBy: { order_index: 'asc' },
    });
    const quotes = await this.prisma.quotes.findMany({
      where: { inquiry_id: milestone.estimate.inquiry_id },
      select: { id: true },
    });
    for (const quote of quotes) {
      const existing = await this.prisma.quote_payment_milestones.findMany({
        where: { quote_id: quote.id },
      });
      if (existing.length === 0) {
        await this.prisma.quote_payment_milestones.createMany({
          data: estimateMilestones.map((row) => ({
            quote_id: quote.id,
            label: row.label,
            amount: row.amount,
            due_date: row.due_date,
            status: row.status,
            notes: row.notes,
            order_index: row.order_index,
          })),
        });
        continue;
      }
      await this.prisma.quote_payment_milestones.updateMany({
        where: { quote_id: quote.id, order_index: milestone.order_index },
        data: { due_date: stored },
      });
    }
    return updated;
  }

  async updateMilestoneStatus(milestoneId: number, status: string) {
    return this.prisma.estimate_payment_milestones.update({
      where: { id: milestoneId },
      data: { status },
    });
  }

  async getDefaultTemplate(brandId: number) {
    return this.prisma.payment_schedule_templates.findFirst({
      where: { brand_id: brandId, is_default: true, is_active: true },
      include: { rules: { orderBy: { order_index: 'asc' } } },
    });
  }

  // ── Apply template to a quote → create resolved milestones ──────────────────

  async applyToQuote(quoteId: number, dto: ApplyScheduleToQuoteDto) {
    const template = await this.prisma.payment_schedule_templates.findUnique({
      where: { id: dto.template_id },
      include: { rules: { orderBy: { order_index: 'asc' } } },
    });
    if (!template) throw new NotFoundException(`Template ${dto.template_id} not found`);

    const milestones = this.resolveRuleMilestones(
      template.rules, new Date(dto.booking_date), new Date(dto.event_date), dto.total_amount,
    ).map(m => ({ ...m, quote_id: quoteId }));

    await this.prisma.$transaction(async (tx) => {
      await tx.quote_payment_milestones.deleteMany({ where: { quote_id: quoteId } });
      await tx.quote_payment_milestones.createMany({ data: milestones });
      await tx.quotes.update({
        where: { id: quoteId },
        data: {
          schedule_template_id: dto.template_id,
          deposit_required: milestones[0]?.amount ?? null,
        },
      });
    });

    const result = await this.getMilestonesForQuote(quoteId);

    // Regenerate draft invoices to reflect new milestones
    await this.regenerateInvoicesFromQuote(quoteId);

    return result;
  }
  private async regenerateInvoicesFromQuote(quoteId: number) {
    const quote = await this.prisma.quotes.findUnique({
      where: { id: quoteId },
      select: {
        inquiry_id: true,
        inquiry: { select: { contact: { select: { brand_id: true } } } },
      },
    });
    if (!quote?.inquiry?.contact?.brand_id) return;

    try {
      await this.invoicesService.autoGenerateFromQuoteMilestones(
        quote.inquiry_id,
        quote.inquiry.contact.brand_id,
      );
    } catch (err) {
      this.logger.error(`Failed to regenerate invoices after quote milestone change: ${err instanceof Error ? err.message : err}`);
    }
  }

  async getMilestonesForQuote(quoteId: number) {
    return this.prisma.quote_payment_milestones.findMany({
      where: { quote_id: quoteId },
      orderBy: { order_index: 'asc' },
    });
  }

  async updateQuoteMilestoneStatus(milestoneId: number, status: string) {
    return this.prisma.quote_payment_milestones.update({
      where: { id: milestoneId },
      data: { status },
    });
  }
}
