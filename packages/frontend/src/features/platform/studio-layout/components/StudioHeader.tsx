"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
    AppBar,
    Toolbar,
    Typography,
    Box,
    Menu,
    MenuItem,
    Avatar,
    Divider,
    Tooltip,
    CircularProgress,
    Badge,
    IconButton,
    Popover,
    Stack,
    Button,
} from "@mui/material";
import {
    Settings as SettingsIcon,
    Logout as LogoutIcon,
    NotificationsNone as NotificationsNoneIcon,
    Menu as MenuIcon,
    Close as CloseIcon,
    CalendarMonth as CalendarIcon,
} from "@mui/icons-material";
import { useAuth } from "@/features/platform/auth";
import { BrandSelector } from "@/features/platform/brand";
import { apiClient } from "@/shared/api/client";
import { useStudioNav } from "../StudioNavContext";

type StudioNotice = {
    id: number;
    message: string;
    link_url: string | null;
    is_read: boolean;
    created_at: string | null;
};

function noticeTime(value: string | null): string {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function NotificationBell() {
    const router = useRouter();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const [count, setCount] = useState(0);
    const [items, setItems] = useState<StudioNotice[]>([]);

    const load = useCallback(() => {
        apiClient
            .get<{ unreadCount: number; items: StudioNotice[] }>("/api/notifications")
            .then((data) => {
                setCount(data.unreadCount);
                setItems(data.items);
            })
            .catch(() => {
                setCount(0);
                setItems([]);
            });
    }, []);

    useEffect(() => {
        load();
        const timer = window.setInterval(load, 30_000);
        return () => window.clearInterval(timer);
    }, [load]);

    const markAll = async () => {
        await apiClient.post("/api/notifications/read-all", {});
        load();
    };

    return (
        <>
            <Tooltip title="Notifications" arrow>
                <IconButton
                    onClick={(event) => {
                        setAnchor(event.currentTarget);
                        load();
                    }}
                    aria-label="Notifications"
                    sx={{ width: 44, height: 44 }}
                >
                    <Badge badgeContent={count} color="error" max={9}>
                        <NotificationsNoneIcon sx={{ color: "text.secondary" }} />
                    </Badge>
                </IconButton>
            </Tooltip>
            <Popover
                open={Boolean(anchor)}
                anchorEl={anchor}
                onClose={() => setAnchor(null)}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
                PaperProps={{ sx: { mt: 1 } }}
            >
                <Stack sx={{ width: 320, maxHeight: 380, overflow: "auto", py: 1 }}>
                    {count > 0 && (
                        <Box sx={{ display: "flex", justifyContent: "flex-end", px: 1 }}>
                            <Button size="small" onClick={markAll}>
                                Mark all read
                            </Button>
                        </Box>
                    )}
                    {items.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }}>
                            No notifications.
                        </Typography>
                    ) : (
                        items.map((item) => (
                            <MenuItem
                                key={item.id}
                                onClick={async () => {
                                    if (!item.is_read) {
                                        await apiClient.post(`/api/notifications/${item.id}/read`, {});
                                    }
                                    setAnchor(null);
                                    if (item.link_url) router.push(item.link_url);
                                    load();
                                }}
                                sx={{
                                    whiteSpace: "normal",
                                    alignItems: "flex-start",
                                    flexDirection: "column",
                                    fontWeight: item.is_read ? 400 : 700,
                                    bgcolor: item.is_read ? "transparent" : "action.hover",
                                }}
                            >
                                {item.message}
                                {item.created_at && (
                                    <Typography variant="caption" color="text.secondary">{noticeTime(item.created_at)}</Typography>
                                )}
                            </MenuItem>
                        ))
                    )}
                </Stack>
            </Popover>
        </>
    );
}

export default function StudioHeader() {
    const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
    const { user, logout, isLoading } = useAuth();
    const router = useRouter();
    const { mobileNavOpen, toggleMobileNav } = useStudioNav();

    const handleMenu = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const handleLogout = () => {
        handleClose();
        logout();
        // Explicitly redirect to login page
        router.push('/login');
    };

    const handleNavigateToSettings = () => {
        handleClose();
        router.push('/settings');
    };

    // Generate initials from user first and last name - same logic as user management table
    const getUserInitials = (firstName?: string, lastName?: string) => {
        const first = firstName?.charAt(0) || "";
        const last = lastName?.charAt(0) || "";
        return `${first}${last}`.toUpperCase();
    };

    const getUserDisplayName = (firstName?: string, lastName?: string, email?: string) => {
        // If we have both first and last name, use them
        if (firstName && lastName) {
            return `${firstName} ${lastName}`;
        }
        // If we have only first name or only last name
        if (firstName || lastName) {
            return firstName || lastName || "";
        }
        // Fall back to email username if no name is available
        if (email) {
            const username = email.split("@")[0];
            // Convert email username (e.g. john.doe) to capitalized name (e.g. John Doe)
            return username
                .replace(/[._]/g, " ")
                .split(" ")
                .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                .join(" ");
        }
        return "User";
    };

    // Get current date in a nice format
    const getCurrentDay = () => {
        const today = new Date();
        return today.getDate().toString();
    };

    const handleNavigateToCalendar = () => {
        router.push('/calendar');
    };

    return (
        <AppBar
            position="fixed"
            elevation={0}
            sx={{
                bgcolor: "background.paper",
                borderBottom: 1,
                borderColor: "divider",
                zIndex: 1300, // Higher than sidebar
                backdropFilter: "blur(20px)",
                background: "background.paper",
            }}
        >
            <Toolbar
                sx={{
                    minHeight: { xs: 56, md: 64 },
                    px: { xs: 1, sm: 2 },
                    gap: { xs: 0.5, md: 1 },
                }}
            >
                <IconButton
                    color="inherit"
                    aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"}
                    edge="start"
                    onClick={toggleMobileNav}
                    sx={{
                        display: { xs: "inline-flex", md: "none" },
                        width: 44,
                        height: 44,
                        color: "text.secondary",
                    }}
                >
                    {mobileNavOpen ? <CloseIcon /> : <MenuIcon />}
                </IconButton>
                {/* Wordmark: hide below md so hamburger + brand + essentials fit */}
                <Box sx={{ flexGrow: 0, display: { xs: "none", md: "block" } }}>
                    <Typography
                        variant="h6"
                        component="div"
                        sx={{
                            fontWeight: 600,
                            fontSize: "1.375rem",
                            display: "flex",
                            alignItems: "center",
                            gap: 0.5,
                        }}
                    >
                        <Box
                            component="span"
                            sx={{
                                background: "linear-gradient(135deg, #2196F3 0%, #21CBF3 100%)",
                                backgroundClip: "text",
                                WebkitBackgroundClip: "text",
                                WebkitTextFillColor: "transparent",
                                fontWeight: 700,
                            }}
                        >
                            ProjectFlo
                        </Box>
                        <Box
                            component="span"
                            sx={{
                                color: "text.secondary",
                                fontWeight: 400,
                                fontSize: "1.125rem",
                            }}
                        >
                            Studio
                        </Box>
                    </Typography>
                </Box>

                {/* Brand Selector — compact avatar-only below md */}
                <Box
                    sx={{
                        flexGrow: 1,
                        display: "flex",
                        justifyContent: { xs: "flex-start", md: "center" },
                        mx: { xs: 0.5, md: 3 },
                        minWidth: 0,
                    }}
                >
                    <BrandSelector />
                </Box>

                <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 0.25, md: 1 }, flexShrink: 0 }}>
                    <NotificationBell />
                    {/* Calendar: desktop toolbar; mobile via account menu */}
                    <Tooltip title="Go to Calendar" arrow>
                        <Box
                            onClick={handleNavigateToCalendar}
                            role="button"
                            aria-label="Go to Calendar"
                            sx={{
                                position: "relative",
                                width: 44,
                                height: 44,
                                cursor: "pointer",
                                borderRadius: 2,
                                transition: "all 0.2s ease",
                                display: { xs: "none", md: "flex" },
                                alignItems: "center",
                                justifyContent: "center",
                                "&:hover": {
                                    backgroundColor: "action.hover",
                                    transform: "translateY(-1px)",
                                },
                            }}
                        >
                            {/* Calendar Outline */}
                            <Box
                                sx={{
                                    position: "relative",
                                    width: 28,
                                    height: 28,
                                    border: "2px solid",
                                    borderColor: "text.secondary",
                                    borderRadius: 1,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                }}
                            >
                                {/* Calendar Top Line */}
                                <Box
                                    sx={{
                                        position: "absolute",
                                        top: 4,
                                        left: 4,
                                        right: 4,
                                        height: "1px",
                                        backgroundColor: "text.secondary",
                                    }}
                                />

                                {/* Calendar Rings */}
                                <Box
                                    sx={{
                                        position: "absolute",
                                        top: -4,
                                        left: 6,
                                        width: "2px",
                                        height: 8,
                                        backgroundColor: "text.secondary",
                                        borderRadius: 1,
                                    }}
                                />
                                <Box
                                    sx={{
                                        position: "absolute",
                                        top: -4,
                                        right: 6,
                                        width: "2px",
                                        height: 8,
                                        backgroundColor: "text.secondary",
                                        borderRadius: 1,
                                    }}
                                />

                                {/* Day Number */}
                                <Typography
                                    variant="caption"
                                    sx={{
                                        color: "text.primary",
                                        fontSize: "0.75rem",
                                        fontWeight: 600,
                                        lineHeight: 1,
                                        mt: 0.5,
                                    }}
                                >
                                    {getCurrentDay()}
                                </Typography>
                            </Box>
                        </Box>
                    </Tooltip>

                    {/* User Info Section with Clickable Avatar */}
                    {isLoading ? (
                        <CircularProgress size={24} sx={{ color: "text.secondary" }} />
                    ) : user ? (
                        <Tooltip title="Account settings" arrow>
                            <Box
                                sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: { xs: 0, md: 1.5 },
                                    cursor: "pointer",
                                    borderRadius: 2,
                                    padding: { xs: 0.5, md: 1 },
                                    minWidth: 44,
                                    minHeight: 44,
                                    transition: "background-color 0.2s",
                                    "&:hover": {
                                        backgroundColor: "action.hover",
                                    },
                                }}
                                onClick={handleMenu}
                                aria-label="account menu"
                                aria-controls="menu-appbar"
                                aria-haspopup="true"
                            >
                                <Box
                                    sx={{
                                        display: { xs: "none", sm: "flex" },
                                        flexDirection: "column",
                                        alignItems: "flex-end",
                                    }}
                                >
                                    <Typography
                                        variant="body2"
                                        sx={{
                                            color: "text.primary",
                                            fontWeight: 500,
                                            lineHeight: 1.2,
                                        }}
                                    >
                                        {getUserDisplayName(user.first_name, user.last_name, user.email)}
                                    </Typography>
                                    <Typography
                                        variant="caption"
                                        sx={{
                                            color: "text.secondary",
                                            lineHeight: 1,
                                        }}
                                    >
                                        {user.email}
                                    </Typography>
                                </Box>
                                <Avatar
                                    sx={{
                                        width: 40,
                                        height: 40,
                                        bgcolor: "primary.main",
                                        fontSize: "0.875rem",
                                        fontWeight: 600,
                                    }}
                                >
                                    {getUserInitials(user.first_name, user.last_name)}
                                </Avatar>
                            </Box>
                        </Tooltip>
                    ) : null}

                    <Menu
                        id="menu-appbar"
                        anchorEl={anchorEl}
                        anchorOrigin={{
                            vertical: "bottom",
                            horizontal: "right",
                        }}
                        keepMounted
                        transformOrigin={{
                            vertical: "top",
                            horizontal: "right",
                        }}
                        open={Boolean(anchorEl)}
                        onClose={handleClose}
                        PaperProps={{
                            elevation: 3,
                            sx: {
                                minWidth: '200px',
                                mt: 1,
                                borderRadius: 2,
                                padding: '4px 0'
                            }
                        }}
                    >
                        <MenuItem
                            onClick={() => {
                                handleClose();
                                handleNavigateToCalendar();
                            }}
                            sx={{ display: { xs: "flex", md: "none" } }}
                        >
                            <CalendarIcon fontSize="small" sx={{ mr: 1.5 }} />
                            Calendar
                        </MenuItem>
                        <MenuItem onClick={handleNavigateToSettings}>
                            <SettingsIcon fontSize="small" sx={{ mr: 1.5 }} />
                            Settings
                        </MenuItem>
                        <Divider sx={{ my: 1 }} />
                        <MenuItem onClick={handleLogout} sx={{ color: 'error.main' }}>
                            <LogoutIcon fontSize="small" sx={{ mr: 1.5 }} />
                            Logout
                        </MenuItem>
                    </Menu>
                </Box>
            </Toolbar>
        </AppBar>
    );
}
