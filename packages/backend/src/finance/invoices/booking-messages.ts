import { formatUtcDay } from './deposit-schedule';

export const BOOKING_CONFIRMATION_TYPE = 'booking_confirmation';
export const RECEIPT_TASK = 'Send Receipt';
export const BOOKING_CONFIRMATION_TASK = 'Send Booking Confirmation';

export function receiptLogType(invoiceId: number): string {
  return `receipt:${invoiceId}`;
}

export function parseReceiptInvoiceId(type: string | null | undefined): number | null {
  if (!type?.startsWith('receipt:')) return null;
  const id = Number(type.slice('receipt:'.length));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function formatCloseoutMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: currency || 'GBP',
  }).format(amount);
}

export function formatCloseoutDay(value: Date): string {
  return formatUtcDay(value);
}

export function buildReceiptMessage(input: {
  firstName: string;
  brandName: string;
  amountLabel: string;
  invoiceNumber: string;
  method: string;
  paidOnLabel: string;
}): string {
  return [
    `Hi ${input.firstName},`,
    '',
    `We've received your booking deposit of ${input.amountLabel} for invoice ${input.invoiceNumber}, paid by ${input.method} on ${input.paidOnLabel}.`,
    '',
    `This receipt is saved on your payments page with ${input.brandName}.`,
    '',
    input.brandName,
  ].join('\n');
}

export function buildBookingConfirmationMessage(input: {
  firstName: string;
  brandName: string;
  weddingDateLabel: string;
  packageName: string;
  depositLabel: string;
  balanceLabel: string | null;
  balanceDueLabel: string | null;
}): string {
  const lines = [
    `Hi ${input.firstName},`,
    '',
    `Your wedding with ${input.brandName} is confirmed.`,
    '',
    `Date: ${input.weddingDateLabel}`,
    `Package: ${input.packageName}`,
    `Deposit received: ${input.depositLabel}`,
  ];
  if (input.balanceLabel && input.balanceDueLabel) {
    lines.push(`Balance: ${input.balanceLabel}, due ${input.balanceDueLabel}`);
  }
  lines.push(
    '',
    input.balanceDueLabel
      ? `Next, we'll plan the day with you. The remaining balance is due on ${input.balanceDueLabel}, and you can pay it from your payments page.`
      : `Next, we'll plan the day with you. Your payments page has the record of what you've paid.`,
    '',
    input.brandName,
  );
  return lines.join('\n');
}
