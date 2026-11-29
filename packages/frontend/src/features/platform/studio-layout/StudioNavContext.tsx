"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";

/** Matches the permanent studio sidebar width and main content `marginLeft` on `md+`. */
export const STUDIO_SIDEBAR_WIDTH_PX = 280;

/** Matches `StudioHeader` toolbar `minHeight`. */
export const STUDIO_HEADER_HEIGHT_PX = 64;

type StudioNavContextValue = {
    mobileNavOpen: boolean;
    setMobileNavOpen: (open: boolean) => void;
    toggleMobileNav: () => void;
    closeMobileNav: () => void;
};

const StudioNavContext = createContext<StudioNavContextValue | undefined>(undefined);

export function StudioNavProvider({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const [mobileNavOpen, setMobileNavOpen] = useState(false);

    const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);
    const toggleMobileNav = useCallback(() => setMobileNavOpen((open) => !open), []);

    // Close the overlay when the route changes (nav link taps).
    useEffect(() => {
        setMobileNavOpen(false);
    }, [pathname]);

    const value = useMemo(
        () => ({
            mobileNavOpen,
            setMobileNavOpen,
            toggleMobileNav,
            closeMobileNav,
        }),
        [mobileNavOpen, toggleMobileNav, closeMobileNav],
    );

    return <StudioNavContext.Provider value={value}>{children}</StudioNavContext.Provider>;
}

export function useStudioNav(): StudioNavContextValue {
    const ctx = useContext(StudioNavContext);
    if (!ctx) {
        throw new Error("useStudioNav must be used within StudioNavProvider");
    }
    return ctx;
}
