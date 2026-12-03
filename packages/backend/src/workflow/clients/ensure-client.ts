import { Prisma, PrismaClient } from '@prisma/client';
import {
    AccountBrandMismatchError,
    AccountMatch,
    AccountNotAvailableError,
    AccountSelectionRequiredError,
    resolveAccountChoice,
} from './account-choice';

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

async function loadContact(db: Db, contactId: number, brandId: number) {
    const contact = await db.contacts.findUnique({
        where: { id: contactId },
        select: { id: true, brand_id: true, first_name: true, last_name: true },
    });
    if (!contact) throw new AccountNotAvailableError();
    if (contact.brand_id != null && contact.brand_id !== brandId) {
        throw new AccountBrandMismatchError();
    }
    return contact;
}

/** Decide the account before an inquiry row is written. Does not create one. */
export async function previewAccountChoice(
    db: Db,
    input: { contactId: number; brandId: number; clientId?: number },
) {
    await loadContact(db, input.contactId, input.brandId);
    const matches = await accountsForContact(db, input.contactId, input.brandId);
    const choice = resolveAccountChoice(matches, input.clientId);
    if (choice.kind === 'selection_required') throw new AccountSelectionRequiredError(choice.accounts);
    if (choice.kind === 'not_a_member') throw new AccountNotAvailableError();
    return choice;
}

function displayName(firstName: string | null, lastName: string | null): string {
    return [firstName, lastName].filter(Boolean).join(' ') || 'Customer';
}

async function accountsForContact(db: Db, contactId: number, brandId: number): Promise<AccountMatch[]> {
    const memberships = await db.client_contacts.findMany({
        where: {
            contact_id: contactId,
            client: { archived_at: null, brand_id: brandId },
        },
        select: {
            client_id: true,
            client: { select: { display_name: true } },
        },
        orderBy: { client_id: 'asc' },
    });
    return memberships.map((membership) => ({
        id: membership.client_id,
        displayName: membership.client.display_name,
    }));
}

async function pointInquiryAtAccount(db: Db, inquiryId: number, clientId: number): Promise<void> {
    const account = await db.clients.findUnique({
        where: { id: clientId },
        select: {
            id: true,
            inquiry_id: true,
            inquiry: { select: { status: true, archived_at: true } },
        },
    });
    if (!account) return;

    const linked = account.inquiry
        ? { status: account.inquiry.status, archivedAt: account.inquiry.archived_at }
        : null;
    const canRetarget = account.inquiry_id == null || shouldRetargetClientInquiry(account.inquiry_id == null ? null : linked);
    if (account.inquiry_id !== inquiryId && canRetarget) {
        const holder = await db.clients.findUnique({
            where: { inquiry_id: inquiryId },
            select: { id: true },
        });
        if (!holder || holder.id === account.id) {
            await db.clients.update({
                where: { id: account.id },
                data: { inquiry_id: inquiryId },
            });
        }
    }

    const current = await db.inquiries.findUnique({
        where: { id: inquiryId },
        select: { workflow_status: true },
    });
    let nextStatus: Prisma.InputJsonValue | undefined;
    if (current?.workflow_status && typeof current.workflow_status === 'object' && !Array.isArray(current.workflow_status)) {
        const { account_link_pending: _pending, ...rest } = current.workflow_status as Record<string, unknown>;
        const cleaned = Object.fromEntries(
            Object.entries(rest).filter(([, value]) => typeof value === 'string').map(([key, value]) => [key, value as string]),
        );
        nextStatus = cleaned;
    }

    await db.inquiries.update({
        where: { id: inquiryId },
        data: {
            client_id: clientId,
            ...(nextStatus ? { workflow_status: nextStatus } : {}),
        },
    });
}

/**
 * Attach an inquiry to the contact's customer account in this brand.
 * Creates an Individual account when the contact has none.
 * Refuses to choose when the contact already belongs to more than one.
 */
export async function ensureClientForInquiry(
    db: Db,
    input: { contactId: number; inquiryId: number; brandId: number; clientId?: number },
): Promise<{ id: number }> {
    const contact = await loadContact(db, input.contactId, input.brandId);

    const matches = await accountsForContact(db, contact.id, input.brandId);
    const choice = resolveAccountChoice(matches, input.clientId);
    if (choice.kind === 'selection_required') throw new AccountSelectionRequiredError(choice.accounts);
    if (choice.kind === 'not_a_member') throw new AccountNotAvailableError();

    if (choice.kind === 'use') {
        await pointInquiryAtAccount(db, input.inquiryId, choice.clientId);
        return { id: choice.clientId };
    }

    if (contact.brand_id == null) {
        await db.contacts.update({
            where: { id: contact.id },
            data: { brand_id: input.brandId },
        });
    }

    try {
        const created = await db.clients.create({
            data: {
                contact_id: contact.id,
                brand_id: input.brandId,
                display_name: displayName(contact.first_name, contact.last_name),
                account_type: 'Individual',
                inquiry_id: input.inquiryId,
                memberships: {
                    create: {
                        contact_id: contact.id,
                        is_primary: true,
                        account_role: 'primary',
                        email_updates: true,
                    },
                },
            },
            select: { id: true },
        });
        await db.inquiries.update({
            where: { id: input.inquiryId },
            data: { client_id: created.id },
        });
        return created;
    } catch (error) {
        if (!isUniqueConflict(error)) throw error;
        const again = await accountsForContact(db, contact.id, input.brandId);
        const retry = resolveAccountChoice(again, input.clientId);
        if (retry.kind !== 'use') throw error;
        await pointInquiryAtAccount(db, input.inquiryId, retry.clientId);
        return { id: retry.clientId };
    }
}

export function isAccountLinkPending(workflowStatus: unknown): boolean {
    if (!workflowStatus || typeof workflowStatus !== 'object' || Array.isArray(workflowStatus)) {
        return false;
    }
    const flag = (workflowStatus as Record<string, unknown>).account_link_pending;
    return flag === true || flag === 'true';
}

/** Customers list backfill: an inquiry with no account still belongs on the page. */
export async function ensureClientsForBrand(db: Db, brandId: number): Promise<void> {
    const rows = await db.inquiries.findMany({
        where: { client_id: null, contact: { brand_id: brandId } },
        select: { id: true, contact_id: true, status: true, archived_at: true, workflow_status: true },
    });

    const byContact = new Map<number, Array<{ id: number; status: string; archivedAt: Date | null }>>();
    for (const row of rows) {
        // Public intake left these unlinked until the studio confirms the account.
        if (isAccountLinkPending(row.workflow_status)) continue;
        const group = byContact.get(row.contact_id) ?? [];
        group.push({ id: row.id, status: row.status, archivedAt: row.archived_at });
        byContact.set(row.contact_id, group);
    }

    for (const [contactId, group] of byContact) {
        const chosen = pickInquiryForClient(group);
        if (!chosen) continue;
        const matches = await accountsForContact(db, contactId, brandId);
        if (matches.length > 1) continue;
        const account = await ensureClientForInquiry(db, { contactId, inquiryId: chosen.id, brandId });
        const rest = group.filter((inquiry) => inquiry.id !== chosen.id);
        if (rest.length === 0) continue;
        await db.inquiries.updateMany({
            where: { id: { in: rest.map((inquiry) => inquiry.id) }, client_id: null },
            data: { client_id: account.id },
        });
    }
}
