import { apiClient, unwrapList } from '@/shared/api/client';
import type { ApiClient } from '@/shared/api/client';
import type { Invoice, CreateInvoiceData, UpdateInvoiceData, RecordPaymentData, BookingCloseout } from '../types';

export function createInvoicesApi(client: ApiClient) {
    return {
        getById: (inquiryId: number, invoiceId: number) =>
            client.get<Invoice>(`/api/inquiries/${inquiryId}/invoices/${invoiceId}`),
        getAllByInquiry: async (inquiryId: number) =>
            unwrapList<Invoice>(await client.get<unknown>(`/api/inquiries/${inquiryId}/invoices`)),
        create: (inquiryId: number, data: CreateInvoiceData) =>
            client.post<Invoice>(`/api/inquiries/${inquiryId}/invoices`, data),
        update: (inquiryId: number, invoiceId: number, data: UpdateInvoiceData) =>
            client.patch<Invoice>(`/api/inquiries/${inquiryId}/invoices/${invoiceId}`, data),
        sendByEmail: (inquiryId: number, invoiceId: number) =>
            client.post<Invoice>(`/api/inquiries/${inquiryId}/invoices/${invoiceId}/email`, {}),
        delete: (inquiryId: number, invoiceId: number) =>
            client.delete<void>(`/api/inquiries/${inquiryId}/invoices/${invoiceId}`),
        regenerate: (inquiryId: number) =>
            client.post<{ success: boolean }>(`/api/inquiries/${inquiryId}/invoices/regenerate`, {}),
        recordPayment: (inquiryId: number, invoiceId: number, data: RecordPaymentData) =>
            client.post<Invoice>(`/api/inquiries/${inquiryId}/invoices/${invoiceId}/payments`, data),
        voidPayment: (inquiryId: number, invoiceId: number, paymentId: number) =>
            client.delete<Invoice>(`/api/inquiries/${inquiryId}/invoices/${invoiceId}/payments/${paymentId}`),
        getCloseout: (inquiryId: number) =>
            client.get<BookingCloseout>(`/api/inquiries/${inquiryId}/invoices/closeout`),
        sendReceipt: (inquiryId: number, invoiceId: number) =>
            client.post<BookingCloseout['receipt']>(`/api/inquiries/${inquiryId}/invoices/${invoiceId}/receipt`, {}),
        sendBookingConfirmation: (inquiryId: number) =>
            client.post<BookingCloseout['confirmation']>(`/api/inquiries/${inquiryId}/invoices/booking-confirmation`, {}),
    };
}

export const invoicesApi = createInvoicesApi(apiClient);

export type InvoicesApi = ReturnType<typeof createInvoicesApi>;
