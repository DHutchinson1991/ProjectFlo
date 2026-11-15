"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../AuthProvider";
import { UnauthorizedPage } from "../UnauthorizedPage/UnauthorizedPage";
import { Loading } from "@/shared/ui";
import { LoginModal } from "@/features/platform/auth/components/LoginModal";

interface ProtectedRouteProps {
    children: React.ReactNode;
    requiredRole?: string;
    requiredRoles?: string[];
    redirectTo?: string;
    showUnauthorizedPage?: boolean;
    fallback?: React.ReactNode;
}

export function ProtectedRoute({
    children,
    requiredRole,
    requiredRoles = [],
    showUnauthorizedPage = false,
}: ProtectedRouteProps) {
    const { user, isAuthenticated, isLoading, connectionError } = useAuth();
    const router = useRouter();

    const mergedRoles = requiredRole ? [...requiredRoles, requiredRole] : requiredRoles;

    // Hold the studio tree until the session and brand key exist.
    // A logged-out visit shows only the login modal, so page effects cannot call the API.
    if (isLoading) {
        return (
            <Loading
                message={connectionError ? `${connectionError} Your session is kept — retrying…` : "Checking authentication..."}
            />
        );
    }

    if (!isAuthenticated) {
        return <LoginModal />;
    }

    if (mergedRoles.length > 0 && user) {
        const hasRequiredRole = mergedRoles.some(
            (role) => user.roles.includes(role) || user.role?.name === role,
        );

        if (!hasRequiredRole) {
            if (showUnauthorizedPage) {
                return (
                    <UnauthorizedPage
                        message="You don't have the required permissions to access this page."
                        requiredRole={mergedRoles.join(", ")}
                    />
                );
            }

            router.push("/unauthorized");
            return null;
        }
    }

    return <>{children}</>;
}
