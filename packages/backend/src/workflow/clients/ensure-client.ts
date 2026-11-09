import { Prisma, PrismaClient } from '@prisma/client';

type Db = Prisma.TransactionClient | PrismaClient;

export function shouldRetargetClientInquiry(
    linked: { status: string; archivedAt: Date | null } | null,
): boolean {
    if (!linked) return true;
    return linked.status === 'Booked' || linked.archivedAt != null;
}

/** Prefer the newest inquiry that is still open. A booked inquiry is the fallback. */
export function pickInquiryForClient<T extends { id: number; status: string; archivedAt: Date | null }>(
    inquiries: T[],
): T | null {
    if (inquiries.length === 0) return null;
    const open = inquiries.filter((inquiry) => !shouldRetargetClientInquiry(inquiry));
    const pool = open.length > 0 ? open : inquiries;
    return pool.reduce((best, inquiry) => (inquiry.id > best.id ? inquiry : best));
}

function isUniqueConflict(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * One contact has one customer. A new inquiry replaces the linked inquiry
 * only when that link is missing or the previous inquiry is already booked.
 */
export async function ensureClientForInquiry(
    db: Db,
    input: { contactId: number; inquiryId: number },
): Promise<{ id: number }> {
    const existing = await db.clients.findUnique({
        where: { contact_id: input.contactId },
        select: {
            id: true,
            inquiry_id: true,
            inquiry: { select: { status: true, archived_at: true } },
        },
    });

    if (!existing) {
        try {
            return await db.clients.create({
                data: { contact_id: input.contactId, inquiry_id: input.inquiryId },
                select: { id: true },
            });
        } catch (error) {
            if (!isUniqueConflict(error)) throw error;
            const raced = await db.clients.findUnique({
                where: { contact_id: input.contactId },
                select: { id: true },
            });
            if (raced) return raced;
            throw error;
        }
    }

    const linked = existing.inquiry
        ? { status: existing.inquiry.status, archivedAt: existing.inquiry.archived_at }
        : null;
    if (
        existing.inquiry_id === input.inquiryId
        || !shouldRetargetClientInquiry(existing.inquiry_id == null ? null : linked)
    ) {
        return { id: existing.id };
    }

    const holder = await db.clients.findUnique({
        where: { inquiry_id: input.inquiryId },
        select: { id: true },
    });
    if (holder && holder.id !== existing.id) return { id: existing.id };

    return db.clients.update({
        where: { id: existing.id },
        data: { inquiry_id: input.inquiryId },
        select: { id: true },
    });
}

/** Customers list backfill: an inquiry with no customer row still belongs on the page. */
export async function ensureClientsForBrand(db: Db, brandId: number): Promise<void> {
    const rows = await db.inquiries.findMany({
        where: { contact: { brand_id: brandId, client: { is: null } } },
        select: { id: true, contact_id: true, status: true, archived_at: true },
    });

    const byContact = new Map<number, Array<{ id: number; status: string; archivedAt: Date | null }>>();
    for (const row of rows) {
        const group = byContact.get(row.contact_id) ?? [];
        group.push({ id: row.id, status: row.status, archivedAt: row.archived_at });
        byContact.set(row.contact_id, group);
    }

    for (const [contactId, group] of byContact) {
        const chosen = pickInquiryForClient(group);
        if (!chosen) continue;
        await ensureClientForInquiry(db, { contactId, inquiryId: chosen.id });
    }
}
