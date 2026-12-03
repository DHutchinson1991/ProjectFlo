"use client";

import React from "react";
import dynamic from "next/dynamic";
import { Box } from "@mui/material";
import { usePathname } from "next/navigation";
import StudioSidebar from "@/features/platform/studio-layout/components/StudioSidebar";
import StudioHeader from "@/features/platform/studio-layout/components/StudioHeader";
import {
    StudioNavProvider,
    STUDIO_SIDEBAR_WIDTH_PX,
} from "@/features/platform/studio-layout/StudioNavContext";
import { StudioRouteWarmer } from "@/features/platform/studio-layout/StudioRouteWarmer";
import { ProtectedRoute } from "@/features/platform/auth";

const GlobalTaskDrawer = dynamic(
    () => import("@/features/workflow/tasks/components/GlobalTaskDrawer"),
);

interface StudioLayoutProps {
    children: React.ReactNode;
}

export default function StudioLayout({ children }: StudioLayoutProps) {
    const pathname = usePathname();
    const isCalendarPage = pathname.startsWith("/calendar");
    const isInquiryPackageReviewPage = /^\/inquiries\/[^/]+\/package(?:\/|$)/.test(pathname);
    const isFilmDetailPage = /^\/films\/\d+/.test(pathname);
    const isInstanceFilmDetailPage = /^\/instance-films\/\d+/.test(pathname);
    const isFullBleedStudioPage = isCalendarPage || isFilmDetailPage || isInstanceFilmDetailPage;
    const hideGlobalTaskDrawer = isInquiryPackageReviewPage || isFilmDetailPage || isInstanceFilmDetailPage || ["/settings", "/packages", "/ai-playground"].some((prefix) => pathname.startsWith(prefix));

    return (
        <ProtectedRoute>
            <StudioNavProvider>
                <StudioRouteWarmer />
                <Box sx={{ display: "flex", minHeight: "100vh" }}>
                    {/* Header - spans across full width */}
                    <StudioHeader />

                    {/* Sidebar - permanent on md+; temporary overlay below */}
                    <StudioSidebar />

                    {/* Main content area */}
                    <Box
                        sx={{
                            flexGrow: 1,
                            display: "flex",
                            flexDirection: "column",
                            bgcolor: "background.default",
                            // Full width on phone/tablet; reserve the rail on desktop
                            marginLeft: { xs: 0, md: `${STUDIO_SIDEBAR_WIDTH_PX}px` },
                            marginTop: "64px", // Account for fixed header height
                            minHeight: "calc(100dvh - 64px)", // Ensure proper minimum height
                            height: isFullBleedStudioPage ? "calc(100dvh - 64px)" : "auto",
                            overflow: isFullBleedStudioPage ? "hidden" : "visible",
                            width: { xs: "100%", md: `calc(100% - ${STUDIO_SIDEBAR_WIDTH_PX}px)` },
                            maxWidth: "100%",
                        }}
                    >
                        {/* Page content */}
                        <Box
                            sx={{
                                flexGrow: 1,
                                // Tighter horizontal inset on phone so StudioTable cards use more width.
                                // Bottom padding clears the fixed GlobalTaskDrawer so the last list rows
                                // stay reachable on phone (desktop pill is taller than the inquiry chip).
                                p: isFullBleedStudioPage ? 0 : { xs: 1.5, md: 3 },
                                pb: isFullBleedStudioPage || hideGlobalTaskDrawer
                                    ? 0
                                    : { xs: "72px", md: "88px" },
                                overflow: isFullBleedStudioPage ? "hidden" : "visible",
                                minHeight: "calc(100dvh - 64px)",
                                height: isFullBleedStudioPage ? "calc(100dvh - 64px)" : "auto",
                            }}
                        >
                            {children}
                        </Box>
                    </Box>
                </Box>
                {!hideGlobalTaskDrawer && <GlobalTaskDrawer />}
            </StudioNavProvider>
        </ProtectedRoute>
    );
}
