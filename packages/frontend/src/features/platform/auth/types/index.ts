/**
 * Authentication and authorization related types — Canonical source.
 */

export interface LoginCredentials {
    email: string;
    password: string;
    rememberMe?: boolean;
}

export interface AuthResponse {
    access_token: string;
    refresh_token: string;
    user: UserProfile;
}

export interface UserProfile {
    id: number;
    email: string;
    first_name?: string;
    last_name?: string;
    phone_number?: string | null;
    roles: string[];
    permissions?: string[];
    email_alerts?: boolean;
    weekly_digest?: boolean;
    role?: {
        id: number;
        name: string;
    };
}

export interface Role {
    id: number;
    name: string;
    description?: string;
}

export interface AuthContextType {
    user: UserProfile | null;
    isAuthenticated: boolean;
    login: (credentials: LoginCredentials) => Promise<void>;
    logout: () => Promise<void>;
    isLoading: boolean;
    token: string | null;
    refreshAuth: () => Promise<void>;
}

export interface AuthProviderProps {
    children: React.ReactNode;
}
