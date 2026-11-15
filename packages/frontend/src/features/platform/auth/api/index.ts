import { apiClient } from '@/shared/api/client';
import type { ApiClient } from '@/shared/api/client';
import type { AuthResponse, LoginCredentials, UserProfile } from '../types';

export function createAuthApi(client: ApiClient) {
  return {
    login: (credentials: LoginCredentials) =>
      client.post<AuthResponse & { refresh_token: string }>(
      '/api/auth/login',
      credentials,
      // A wrong password is a 401 too; it must not trigger a refresh of an older session.
      { skipBrandContext: true, skipAuth: true },
    ),

    getProfile: () =>
      client.get<UserProfile>('/api/auth/profile', { skipBrandContext: true }),

    updateProfile: (profile: {
      first_name?: string;
      last_name?: string;
      email?: string;
      phone_number?: string;
      email_alerts?: boolean;
      weekly_digest?: boolean;
    }) =>
      client.patch<UserProfile>('/api/auth/profile', profile, { skipBrandContext: true }),

    changePassword: (passwords: { currentPassword: string; newPassword: string }) =>
      client.post<{ updated: boolean }>('/api/auth/change-password', passwords, { skipBrandContext: true }),

    logout: () =>
      client.post<{ revoked: boolean }>('/api/auth/logout', {}, { skipBrandContext: true }),

    sessions: () =>
      client.get<Array<{
        id: number;
        user_agent: string | null;
        ip: string | null;
        created_at: string;
        last_used_at: string;
        current: boolean;
      }>>('/api/auth/sessions', { skipBrandContext: true }),

    revokeSession: (id: number) =>
      client.delete<{ revoked: boolean }>(`/api/auth/sessions/${id}`, { skipBrandContext: true }),

    forgotPassword: (email: string) =>
      client.post<{ sent: boolean; resetUrl?: string }>('/api/auth/forgot-password', { email }, { skipBrandContext: true }),

    resetPassword: (token: string, password: string) =>
      client.post<{ updated: boolean }>('/api/auth/reset-password', { token, password }, { skipBrandContext: true }),

    previewInvite: (token: string) =>
      client.get<{ first_name: string; email: string; brand_name: string }>(
        `/api/auth/invites/${encodeURIComponent(token)}`,
        { skipBrandContext: true },
      ),

    acceptInvite: (token: string, password: string) =>
      client.post<AuthResponse>(
        `/api/auth/invites/${encodeURIComponent(token)}`,
        { password },
        { skipBrandContext: true },
      ),

    refresh: (refreshToken: string) =>
      client.post<{ access_token: string; refresh_token: string }>(
      '/api/auth/refresh',
      { refresh_token: refreshToken },
      { skipBrandContext: true },
    ),
  };
}

export const authApi = createAuthApi(apiClient);
export type AuthApi = ReturnType<typeof createAuthApi>;
