/**
 * Client API Response Types
 *
 * Types matching the exact structure returned by the backend API for clients.
 */

import type { ContactApiResponse } from '@/shared/types/user-api';

export interface ClientInvoiceApiResponse {
    id: number;
    invoice_number: string;
    status: string;
    amount: string;
    due_date: string;
    currency: string | null;
}

export interface ClientProjectApiResponse {
    id: number;
    name: string;
    status: string;
    created_at: string;
    start_date: string | null;
    end_date: string | null;
}

export interface ClientApiResponse {
    id: number;
    contact: ContactApiResponse;
    contact_id: number;
    brand_id: number;
    created_at: string;
    updated_at: string;
    projects: ClientProjectApiResponse[];
    latest_project?: ClientProjectApiResponse | null;
}

// Simplified client response for list views
export interface ClientListApiResponse {
    id: number;
    contact: ContactApiResponse;
    contact_id: number;
    partner_name?: string | null;
    couple_name?: string | null;
    inquiry_id?: number | null;
    inquiry_status?: string | null;
    latest_project_id?: number | null;
    latest_project_name: string | null;
    latest_project_status?: string | null;
    latest_wedding_date: string | null;
    project_count?: number;
}

// Enhanced client response for individual client details (getById) with inquiry data
export interface ClientDetailApiResponse {
    id: number;
    contact_id: number;
    inquiry_id: number | null;
    archived_at: string | null;
    contact: ContactApiResponse;
    projects: Array<{
        id: number;
        project_name: string;
        wedding_date: string;
        phase: string;
        booking_date: string | null;
        edit_start_date: string | null;
        archived_at: string | null;
        created_at: string;
        updated_at: string;
        invoices?: ClientInvoiceApiResponse[];
    }>;
    inquiry: {
        id: number;
        source: string;
        status: string;
        event_date: string | null;
        wedding_date: string | null;
        notes: string | null;
        venue_details: string | null;
        lead_source: string | null;
        lead_source_details: string | null;
        contact_id: number;
        created_at: string;
        updated_at: string;
        contact: ContactApiResponse;
    } | null;
}
