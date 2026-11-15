/**
 * Client Types — Canonical source.
 */

import type { Contact } from '@/shared/types/users';
import type { Inquiry } from '@/features/workflow/inquiries/types/inquiry';

export interface ClientInvoice {
    id: number;
    invoice_number: string;
    status: string;
    amount: string;
    due_date: string;
    currency: string | null;
    project_id: number;
    project_name: string;
}

export interface ClientProject {
    id: number;
    name: string;
    status: string;
    created_at: Date;
    start_date?: Date | null;
    end_date?: Date | null;
}

export interface Client {
    id: number;
    contact: Contact;
    contact_id: number;
    brand_id: number;
    created_at: Date;
    updated_at: Date;
    partner_name?: string | null;
    couple_name?: string | null;
    projects: ClientProject[];
    invoices?: ClientInvoice[];
    latest_project?: ClientProject | null;
    inquiry?: Inquiry | null;
    display_name?: string | null;
    account_type?: string;
    memberships?: Array<{
        id: number;
        is_primary: boolean;
        account_role: string;
        email_updates: boolean;
        contact: {
            id: number;
            first_name?: string | null;
            last_name?: string | null;
            email: string;
            phone_number?: string | null;
        };
    }>;
}

export interface ClientListItem {
    id: number;
    contact: Contact;
    contact_id: number;
    display_name?: string | null;
    account_type?: string;
    member_count?: number;
    partner_name?: string | null;
    couple_name?: string | null;
    inquiry_id?: number | null;
    inquiry_status?: string | null;
    latest_project_id?: number | null;
    latest_project_name: string | null;
    latest_project_status?: string | null;
    latest_wedding_date: Date | string | null;
    project_count?: number;
}

export interface CreateClientData {
    first_name: string;
    last_name: string;
    email: string;
    phone_number?: string;
    company_name?: string;
}

export interface UpdateClientData {
    first_name?: string;
    last_name?: string;
    email?: string;
    phone_number?: string;
    company_name?: string;
}
