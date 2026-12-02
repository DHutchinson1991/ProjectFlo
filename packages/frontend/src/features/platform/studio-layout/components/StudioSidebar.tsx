"use client";

import React from "react";
import { usePathname } from "next/navigation";
import {
    Box,
    Drawer,
    List,
    ListItem,
    ListItemIcon,
    ListItemText,
    Paper,
    alpha,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import {
    Dashboard as DashboardIcon,
    Settings as SettingsIcon,
    Inventory as PackagesIcon,
    Folder as ProjectIcon,
    ContactMail as InquiriesIcon,
    Category as ResourcesIcon,
    People as CustomersIcon,
    Assignment as TasksIcon,
} from "@mui/icons-material";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/platform/auth";
import { useBrand } from "@/features/platform/brand";
import {
    STUDIO_HEADER_HEIGHT_PX,
    STUDIO_SIDEBAR_WIDTH_PX,
    useStudioNav,
} from "../StudioNavContext";

const MANAGE_PERMISSIONS = ["manage_brand", "manage_users", "manage_settings"];

const studioNavItems = [
    {
        title: "Dashboard",
        href: "/dashboard",
        icon: <DashboardIcon />,
    },
    {
        title: "Inquiries",
        href: "/inquiries",
        icon: <InquiriesIcon />,
    },
    {
        title: "Customers",
        href: "/clients",
        icon: <CustomersIcon />,
    },
    {
        title: "Projects",
        href: "/projects",
        icon: <ProjectIcon />,
        subItems: [
            { title: "Project Management", href: "/projects" },
        ],
    },
    {
        title: "Services",
        href: "/packages",
        icon: <PackagesIcon />,
        subItems: [
            { title: "Packages", href: "/packages" },
        ],
    },
    {
        title: "Tasks",
        href: "/tasks",
        icon: <TasksIcon />,
        subItems: [
            { title: "Active Tasks", href: "/tasks" },
            { title: "Task Library", href: "/task-library" },
            { title: "Workflows", href: "/workflows" },
        ],
    },
    {
        title: "Assets",
        href: "/crew",
        icon: <ResourcesIcon />,
        subItems: [
            { title: "Crew", href: "/crew" },
            { title: "Locations", href: "/locations" },
            { title: "Equipment Library", href: "/equipment" },
        ],
    },
    {
        title: "Settings",
        href: "/settings",
        icon: <SettingsIcon />,
    },
];

function StudioNavList() {
    const pathname = usePathname();
    const router = useRouter();
    const queryClient = useQueryClient();
    const theme = useTheme();
    const { user } = useAuth();
    const { currentBrand } = useBrand();
    const brandId = currentBrand?.id;
    const timezone = currentBrand?.timezone ?? "UTC";

    const warm = (href: string) => {
        router.prefetch(href);
        if (!brandId) return;
        void import("../warm-studio").then((mod) => {
            void mod.prefetchRouteData(queryClient, brandId, href, timezone);
        });
    };
    const permissions = user?.permissions ?? [];
    const isGlobalAdmin = user?.roles?.includes("Global Admin") ?? false;
    const canViewStudio = isGlobalAdmin || permissions.includes("view_studio");
    const canManageStudio = isGlobalAdmin || permissions.some((permission) => MANAGE_PERMISSIONS.includes(permission));
    const visibleItems = studioNavItems.filter((item) => {
        if (isGlobalAdmin || !user?.permissions) return true;
        if (item.href === "/settings") return canManageStudio;
        return canViewStudio;
    });

    const isActiveItem = (item: { href: string; subItems?: { href: string }[] }) => {
        if (item.href === "/dashboard") {
            return pathname === "/dashboard" || pathname === "/";
        }
        if (item.href === "/packages") {
            return pathname.startsWith("/packages");
        }
        if (item.subItems) {
            return item.subItems.some((sub) => pathname.startsWith(sub.href));
        }
        return pathname.startsWith(item.href);
    };

    return (
        <List sx={{ px: 1, pt: 1, pb: 2 }}>
            {visibleItems.map((item) => (
                <Box key={item.title}>
                    <ListItem
                        component={Link}
                        href={item.href}
                        onMouseEnter={() => warm(item.href)}
                        sx={{
                            color: "inherit",
                            textDecoration: "none",
                            backgroundColor: isActiveItem(item)
                                ? alpha(theme.palette.primary.main, 0.12)
                                : "transparent",
                            borderRadius: 1,
                            mb: 0.5,
                            mx: 1,
                            "&:hover": {
                                backgroundColor: isActiveItem(item)
                                    ? alpha(theme.palette.primary.main, 0.16)
                                    : "action.hover",
                            },
                            transition: "all 0.2s ease",
                        }}
                    >
                        <ListItemIcon
                            sx={{
                                color: isActiveItem(item)
                                    ? "primary.main"
                                    : "text.secondary",
                                minWidth: 40,
                            }}
                        >
                            {item.icon}
                        </ListItemIcon>
                        <ListItemText
                            primary={item.title}
                            primaryTypographyProps={{
                                fontWeight: isActiveItem(item) ? 600 : 500,
                                color: isActiveItem(item)
                                    ? "primary.main"
                                    : "text.primary",
                                fontSize: "0.875rem",
                            }}
                        />
                    </ListItem>
                    {item.subItems && isActiveItem(item) && (
                        <List sx={{ pl: 3, pr: 1 }}>
                            {item.subItems.map((subItem) => (
                                <ListItem
                                    key={subItem.title}
                                    component={Link}
                                    href={subItem.href}
                                    onMouseEnter={() => warm(subItem.href)}
                                    sx={{
                                        color: "inherit",
                                        textDecoration: "none",
                                        backgroundColor:
                                            pathname === subItem.href
                                                ? alpha(theme.palette.primary.main, 0.08)
                                                : "transparent",
                                        borderRadius: 1,
                                        mb: 0.25,
                                        py: 0.75,
                                        "&:hover": {
                                            backgroundColor:
                                                pathname === subItem.href
                                                    ? alpha(theme.palette.primary.main, 0.12)
                                                    : "action.hover",
                                        },
                                        transition: "all 0.2s ease",
                                    }}
                                >
                                    <ListItemText
                                        primary={subItem.title}
                                        primaryTypographyProps={{
                                            variant: "body2",
                                            fontWeight: pathname === subItem.href ? 600 : 400,
                                            color:
                                                pathname === subItem.href
                                                    ? "primary.main"
                                                    : "text.secondary",
                                            fontSize: "0.8125rem",
                                        }}
                                    />
                                </ListItem>
                            ))}
                        </List>
                    )}
                </Box>
            ))}
        </List>
    );
}

const drawerPaperSx = {
    width: STUDIO_SIDEBAR_WIDTH_PX,
    boxSizing: "border-box" as const,
    borderRadius: 0,
    borderRight: "1px solid",
    borderColor: "divider",
    bgcolor: "background.paper",
    backgroundImage: "none",
    top: STUDIO_HEADER_HEIGHT_PX,
    height: `calc(100% - ${STUDIO_HEADER_HEIGHT_PX}px)`,
    overflowY: "auto" as const,
};

export default function StudioSidebar() {
    const { mobileNavOpen, closeMobileNav } = useStudioNav();

    return (
        <>
            {/* Phone / tablet: overlay drawer, closed by default */}
            <Drawer
                variant="temporary"
                open={mobileNavOpen}
                onClose={closeMobileNav}
                ModalProps={{ keepMounted: true }}
                sx={{
                    display: { xs: "block", md: "none" },
                    zIndex: (theme) => theme.zIndex.drawer,
                    "& .MuiDrawer-paper": drawerPaperSx,
                }}
            >
                <StudioNavList />
            </Drawer>

            {/* Desktop: permanent rail — same Paper shell as before */}
            <Paper
                elevation={0}
                sx={{
                    display: { xs: "none", md: "block" },
                    width: STUDIO_SIDEBAR_WIDTH_PX,
                    height: "100vh",
                    position: "fixed",
                    left: 0,
                    top: 0,
                    overflowY: "auto",
                    borderRadius: 0,
                    borderRight: "1px solid",
                    borderColor: "divider",
                    paddingTop: `${STUDIO_HEADER_HEIGHT_PX}px`,
                    bgcolor: "background.paper",
                    backgroundImage: "none",
                    zIndex: 1200,
                }}
            >
                <StudioNavList />
            </Paper>
        </>
    );
}
