export type InvoiceStanding =
  | 'created'
  | 'issued'
  | 'email_attempted'
  | 'email_accepted'
  | 'payment_received';

/**
 * Invoice status is the ledger state. Email timestamps are separate.
 * A generated or issued invoice is not treated as emailed.
 */
export function invoiceStanding(input: {
  status: string;
  amountPaid?: number | null;
  emailAttemptedAt?: Date | string | null;
  emailAcceptedAt?: Date | string | null;
}): { standing: InvoiceStanding; label: string } {
  const paid = Number(input.amountPaid ?? 0);
  if (input.status === 'Paid') return { standing: 'payment_received', label: 'Paid' };
  if (input.status === 'Partially Paid' || paid > 0) {
    return { standing: 'payment_received', label: 'Partially paid' };
  }
  if (input.emailAcceptedAt) return { standing: 'email_accepted', label: 'Emailed' };
  if (input.emailAttemptedAt) return { standing: 'email_attempted', label: 'Email not delivered' };
  if (input.status === 'Draft' || input.status === 'Cancelled' || input.status === 'Voided') {
    return { standing: 'created', label: input.status === 'Draft' ? 'Draft' : input.status };
  }
  if (input.status === 'Overdue') return { standing: 'issued', label: 'Overdue' };
  if (input.status === 'Sent') return { standing: 'issued', label: 'Issued' };
  return { standing: 'created', label: input.status || 'Draft' };
}
