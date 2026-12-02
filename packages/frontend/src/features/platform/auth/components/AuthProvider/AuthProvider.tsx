// packages/frontend/src/features/platform/auth/components/AuthProvider/AuthProvider.tsx
"use client";

import React, {
    createContext,
    useContext,
    useState,
    useEffect,
    useCallback,
    useRef,
} from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import CircularProgress from "@mui/material/CircularProgress";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { keyframes } from "@mui/material/styles";
import { authApi } from '@/features/platform/auth/api';
import {
    ensureBrandContext,
    seedBrandMembersCache,
} from "@/features/platform/brand/resolve-brand";
import {
    ApiError,
    API_UNREACHABLE_MESSAGE,
    DATABASE_UNAVAILABLE_MESSAGE,
    clearAuthTokens,
    getApiBaseUrl,
    getAuthToken,
    getRefreshToken,
    isUnauthorizedApiError,
    refreshAuthStateFromStorage,
    refreshSession,
    setAuthToken,
    setRefreshToken as storeRefreshToken,
    setUnauthorizedCallback,
} from "@/shared/api/client";
import {
    UserProfile,
    LoginCredentials,
    AuthContextType,
    AuthProviderProps,
} from "@/features/platform/auth/types";

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const SESSION_ONLY_FLAG = "projectflo_session_only_flag";
const SESSION_ONLY_COOKIE = "projectflo_session_only";
const LEGACY_SESSION_ONLY_KEY = "projectflo_session_only";

function hasSessionOnlyCookie(): boolean {
    if (typeof document === "undefined") return false;
    return document.cookie.split("; ").some((entry) => entry.startsWith(`${SESSION_ONLY_COOKIE}=`));
}

function writeSessionOnlyCookie(): void {
    document.cookie = `${SESSION_ONLY_COOKIE}=1; Path=/; SameSite=Lax`;
}

function clearSessionOnlyCookie(): void {
    document.cookie = `${SESSION_ONLY_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

function clearLegacySessionMark(): void {
    try {
        sessionStorage.removeItem(LEGACY_SESSION_ONLY_KEY);
    } catch {
        // sessionStorage can throw in private browsing.
    }
}

/** A same-tab mark from the previous build becomes a cookie shared with new tabs. */
function promoteLegacySessionMark(): void {
    try {
        if (sessionStorage.getItem(LEGACY_SESSION_ONLY_KEY)) {
            writeSessionOnlyCookie();
        }
    } catch {
        // Ignore unreadable sessionStorage and fall through to the cookie check.
    }
    clearLegacySessionMark();
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}

// Fade-in animation
const fadeIn = keyframes`
    from { opacity: 0; transform: scale(0.95); }
    to { opacity: 1; transform: scale(1); }
`;

// Pulse animation for the icon
const pulse = keyframes`
    0%, 100% { opacity: 1; }
    50% { opacity: 0.5; }
`;

const AUTH_BOOTSTRAP_TIMEOUT_MS = 8000;
const REFRESH_INTERVAL_MS = 45 * 60 * 1000;
const BOOTSTRAP_RETRY_MAX_MS = 10000;

/** Only the server refusing the session ends it. Everything else is an outage to wait out. */
function sessionIsRejected(error: unknown): boolean {
    if (isUnauthorizedApiError(error)) return true;
    return error instanceof ApiError && error.kind === "client";
}

function connectionMessage(error: unknown): string {
    if (error instanceof ApiError && error.kind === "database") return DATABASE_UNAVAILABLE_MESSAGE;
    if (error instanceof ApiError && error.kind === "server") return "The Project Flo API returned an error.";
    return API_UNREACHABLE_MESSAGE;
}

function toUserProfile(profile: UserProfile): UserProfile {
    return {
        id: profile.id,
        email: profile.email,
        first_name: profile.first_name,
        last_name: profile.last_name,
        phone_number: profile.phone_number,
        roles: profile.roles ?? [],
        permissions: profile.permissions ?? [],
        role: profile.role,
    };
}

async function loadProfileWithBrand(
    queryClient: ReturnType<typeof useQueryClient>,
): Promise<UserProfile> {
    const profile = await authApi.getProfile();
    const userData = toUserProfile(profile);
    const { members } = await ensureBrandContext(userData.id);
    seedBrandMembersCache(queryClient, userData.id, members);
    return userData;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timeoutId = window.setTimeout(() => {
            reject(new Error(message));
        }, timeoutMs);

        promise.then(
            (value) => {
                window.clearTimeout(timeoutId);
                resolve(value);
            },
            (error) => {
                window.clearTimeout(timeoutId);
                reject(error);
            },
        );
    });
}

function SessionExpiredOverlay() {
    const [dots, setDots] = useState("");

    useEffect(() => {
        const interval = setInterval(() => {
            setDots(prev => prev.length >= 3 ? "" : prev + ".");
        }, 500);
        return () => clearInterval(interval);
    }, []);

    return (
        <Box
            sx={{
                position: "fixed",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 9999,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                bgcolor: "rgba(18, 18, 18, 0.97)",
                backdropFilter: "blur(8px)",
                animation: `${fadeIn} 0.3s ease-out`,
            }}
        >
            <Box
                sx={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 3,
                    p: 5,
                    borderRadius: 3,
                    bgcolor: "rgba(30, 30, 30, 0.9)",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    boxShadow: "0 8px 32px rgba(0, 0, 0, 0.4)",
                    maxWidth: 400,
                    textAlign: "center",
                }}
            >
                <Box
                    sx={{
                        width: 64,
                        height: 64,
                        borderRadius: "50%",
                        bgcolor: "rgba(144, 202, 249, 0.1)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        animation: `${pulse} 2s ease-in-out infinite`,
                    }}
                >
                    <LockOutlinedIcon sx={{ fontSize: 32, color: "#90caf9" }} />
                </Box>

                <Box>
                    <Typography
                        variant="h6"
                        sx={{
                            color: "#ffffff",
                            fontWeight: 600,
                            mb: 1,
                        }}
                    >
                        Session Expired
                    </Typography>
                    <Typography
                        variant="body2"
                        sx={{
                            color: "rgba(255, 255, 255, 0.6)",
                            lineHeight: 1.6,
                        }}
                    >
                        Your session has ended for security.
                        <br />
                        Redirecting you to sign in{dots}
                    </Typography>
                </Box>

                <CircularProgress
                    size={20}
                    thickness={5}
                    sx={{ color: "#90caf9", mt: 1 }}
                />
            </Box>
        </Box>
    );
}

export function AuthProvider({ children }: AuthProviderProps) {
    const [user, setUser] = useState<UserProfile | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [token, setToken] = useState<string | null>(null);
    const [sessionExpired, setSessionExpired] = useState(false);
    const [connectionError, setConnectionError] = useState<string | null>(null);
    const isInitializingRef = useRef(false);
    const router = useRouter();
    const queryClient = useQueryClient();
    const logoutRef = useRef<() => Promise<void>>(async () => {});
    const handleSessionExpiredRef = useRef<() => void>(() => {});

    const isAuthenticated = !!user;

    const logout = useCallback(async () => {
        const token = getAuthToken();
        if (token) {
            try {
                await fetch(`${getApiBaseUrl()}/api/auth/logout`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                });
            } catch {
                // The session is already gone.
            }
        }
        clearAuthTokens();
        localStorage.removeItem("userProfile");
        localStorage.removeItem(SESSION_ONLY_FLAG);
        clearSessionOnlyCookie();
        clearLegacySessionMark();
        setToken(null);
        setUser(null);
    }, []);

    // Graceful session expiry: show overlay then redirect
    const handleSessionExpired = useCallback(() => {
        if (isInitializingRef.current) {
            logout();
            return;
        }

        // Don't show overlay if already on login page
        if (window.location.pathname === "/login") {
            logout();
            return;
        }

        setSessionExpired(true);
        logout();

        // Redirect after a brief delay so user sees the message
        const currentPath = window.location.pathname + window.location.search;
        const returnTo = currentPath && currentPath !== "/" ? `?returnTo=${encodeURIComponent(currentPath)}` : "";
        setTimeout(() => {
            router.push(`/login${returnTo}`);
            // Clear the overlay after navigation
            setTimeout(() => setSessionExpired(false), 500);
        }, 2000);
    }, [logout, router]);

    logoutRef.current = logout;
    handleSessionExpiredRef.current = handleSessionExpired;

    // Refresh from storage so a new login does not leave this interval holding a null token.
    useEffect(() => {
        const intervalId = window.setInterval(async () => {
            if (!getRefreshToken()) return;

            const outcome = await refreshSession();
            if (outcome === "refreshed") {
                setToken(getAuthToken());
            } else if (outcome === "rejected") {
                handleSessionExpiredRef.current();
            } else {
                console.warn("Token refresh deferred: API or database unavailable.");
            }
        }, REFRESH_INTERVAL_MS);

        return () => window.clearInterval(intervalId);
    }, []);

    useEffect(() => {
        let cancelled = false;
        isInitializingRef.current = true;

        setUnauthorizedCallback(() => {
            if (isInitializingRef.current) {
                logoutRef.current();
                return;
            }

            handleSessionExpiredRef.current();
        });

        const initializeAuth = async () => {
            // Remember-me off lasts for this browser session, including new tabs.
            // The session cookie is gone after the browser closes.
            promoteLegacySessionMark();
            const isSessionOnly = localStorage.getItem(SESSION_ONLY_FLAG);
            if (isSessionOnly && !hasSessionOnlyCookie()) {
                clearAuthTokens();
                localStorage.removeItem("userProfile");
                localStorage.removeItem(SESSION_ONLY_FLAG);
                if (!cancelled) {
                    setIsLoading(false);
                    isInitializingRef.current = false;
                }
                return;
            }

            refreshAuthStateFromStorage();
            const storedToken = getAuthToken();
            const storedRefreshToken = getRefreshToken();

            if (storedToken && storedRefreshToken) {
                setToken(storedToken);

                let retryMs = 1000;
                while (!cancelled) {
                    try {
                        const profile = await withTimeout(
                            authApi.getProfile(),
                            AUTH_BOOTSTRAP_TIMEOUT_MS,
                            API_UNREACHABLE_MESSAGE,
                        );
                        if (cancelled) return;

                        const freshUser = toUserProfile(profile);
                        const { members } = await ensureBrandContext(freshUser.id);
                        seedBrandMembersCache(queryClient, freshUser.id, members);
                        if (cancelled) return;

                        localStorage.setItem("userProfile", JSON.stringify(freshUser));
                        setUser(freshUser);
                        setConnectionError(null);
                        break;
                    } catch (error) {
                        if (cancelled) return;
                        if (sessionIsRejected(error) || !getRefreshToken()) {
                            // Don't show expired overlay on initial load — just clear and redirect
                            setConnectionError(null);
                            logoutRef.current();
                            break;
                        }
                        // API down, database restarting, or a slow check: keep the session and retry.
                        setConnectionError(connectionMessage(error));
                        await new Promise((resolve) => window.setTimeout(resolve, retryMs));
                        retryMs = Math.min(retryMs * 2, BOOTSTRAP_RETRY_MAX_MS);
                    }
                }
            }

            if (!cancelled) {
                isInitializingRef.current = false;
                setIsLoading(false);
            }
        };

        void initializeAuth();

        return () => {
            cancelled = true;
        };
    }, [queryClient]);

    const login = async (credentials: LoginCredentials) => {
        const response = await authApi.login(credentials);

        const issuedAccessToken = response.access_token;
        setAuthToken(issuedAccessToken);
        storeRefreshToken(response.refresh_token);
        setToken(issuedAccessToken);

        try {
            const userData = await loadProfileWithBrand(queryClient);

            if (!credentials.rememberMe) {
                localStorage.setItem(SESSION_ONLY_FLAG, "true");
                writeSessionOnlyCookie();
            } else {
                localStorage.removeItem(SESSION_ONLY_FLAG);
                clearSessionOnlyCookie();
            }
            clearLegacySessionMark();

            localStorage.setItem("userProfile", JSON.stringify(userData));
            setUser(userData);
            setSessionExpired(false);
        } catch (error) {
            if (getAuthToken() === issuedAccessToken) {
                clearAuthTokens();
                setToken(null);
            }
            throw error instanceof Error ? error : new Error("Sign in failed.");
        }
    };

    const refreshAuth = async () => {
        try {
            const profile = await authApi.getProfile();
            const userData = toUserProfile(profile);

            setUser(userData);
            localStorage.setItem("userProfile", JSON.stringify(userData));
        } catch (error) {
            console.error("Auth refresh failed:", error);
            if (sessionIsRejected(error)) handleSessionExpired();
        }
    };

    const value: AuthContextType = {
        user,
        isAuthenticated,
        isLoading,
        login,
        logout,
        refreshAuth,
        token,
        connectionError,
    };

    return (
        <AuthContext.Provider value={value}>
            {sessionExpired && <SessionExpiredOverlay />}
            {children}
        </AuthContext.Provider>
    );
}
