import { apiClient } from '@/shared/api/client';
import type { ApiClient } from '@/shared/api/client';
import type { Client, ClientInvoice, ClientListItem, CreateClientData, UpdateClientData } from '../types';
import type { ClientDetailApiResponse } from '../types/client-api';
import type { Contact, NewContactData, UpdateContactDto } from '@/shared/types/users';
import type { ContactApiResponse } from '@/shared/types/user-api';
import { mapContactResponse } from '@/shared/types/user-mappers';

export function createClientsApi(client: ApiClient) {
  return {
    getAll: () =>
      client.get<ClientListItem[]>('/api/clients'),

    getById: async (id: number): Promise<Client> => {
      const raw = await client.get<ClientDetailApiResponse>(`/api/clients/${id}`);
      const invoices: ClientInvoice[] = raw.projects.flatMap((project) =>
        (project.invoices ?? []).map((invoice) => ({
          id: invoice.id,
          invoice_number: invoice.invoice_number,
          status: invoice.status,
          amount: String(invoice.amount),
          due_date: invoice.due_date,
          currency: invoice.currency,
          project_id: project.id,
          project_name: project.project_name,
        })),
      );
      return { ...(raw as unknown as Client), invoices };
    },

    create: (data: CreateClientData) =>
      client.post<ClientListItem>('/api/clients', data),

    update: (id: number, data: UpdateClientData) =>
      client.put<ClientListItem>(`/api/clients/${id}`, data),

    delete: (id: number) =>
      client.delete<void>(`/api/clients/${id}`),

    addMember: (id: number, data: { first_name: string; last_name: string; email: string; phone_number?: string }) =>
      client.post<Client>(`/api/clients/${id}/members`, data),
  };
}

export function createContactsApi(client: ApiClient) {
  return {
    getAll: async (): Promise<Contact[]> => {
      const raw = await client.get<ContactApiResponse[]>('/api/contacts');
      return raw.map(mapContactResponse);
    },

    getById: async (id: number): Promise<Contact> => {
      const raw = await client.get<ContactApiResponse>(`/api/contacts/${id}`);
      return mapContactResponse(raw);
    },

    create: async (data: NewContactData): Promise<Contact> => {
      const raw = await client.post<ContactApiResponse>('/api/contacts', data);
      return mapContactResponse(raw);
    },

    update: async (id: number, data: UpdateContactDto): Promise<Contact> => {
      const raw = await client.patch<ContactApiResponse>(`/api/contacts/${id}`, data);
      return mapContactResponse(raw);
    },

    delete: (id: number) =>
      client.delete<void>(`/api/contacts/${id}`),
  };
}

export const clientsApi = createClientsApi(apiClient);
export const contactsApi = createContactsApi(apiClient);

export type ClientsApi = ReturnType<typeof createClientsApi>;
export type ContactsApi = ReturnType<typeof createContactsApi>;
