interface DepositCandidate {
    id: number;
    status: string;
    due_date: string;
    milestone?: { order_index: number } | null;
}

/** The booking deposit is the earliest milestone, otherwise the earliest due date. */
export function pickDepositInvoiceId(invoices: DepositCandidate[]): number | null {
    const live = invoices.filter((invoice) => invoice.status !== 'Cancelled' && invoice.status !== 'Voided');
    if (live.length === 0) return null;
    const ranked = live.filter((invoice) => invoice.milestone?.order_index != null);
    const pool = ranked.length > 0 ? ranked : live;
    return pool.reduce((best, invoice) => {
        const bestOrder = best.milestone?.order_index;
        const order = invoice.milestone?.order_index;
        if (bestOrder != null && order != null && order !== bestOrder) {
            return order < bestOrder ? invoice : best;
        }
        return new Date(invoice.due_date).getTime() < new Date(best.due_date).getTime() ? invoice : best;
    }).id;
}
