const CLIENT_ROLES = ["Client", "Client Manager"];

export function getSafeReturnPath(raw: string | null | undefined): string | null {
    if (!raw) return null;
    if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/login")) {
        return null;
    }
    return raw;
}

export function isClientUser(
    roles: string[] | undefined,
    roleName?: string,
): boolean {
    return CLIENT_ROLES.some((role) => roles?.includes(role) || roleName === role);
}

export function resolvePostLoginPath(
    user: { roles?: string[]; role?: { name?: string } } | null | undefined,
    returnTo?: string | null,
): string {
    const safeReturn = getSafeReturnPath(returnTo);
    if (safeReturn) return safeReturn;
    if (isClientUser(user?.roles, user?.role?.name)) return "/portal";
    return "/inquiries";
}
