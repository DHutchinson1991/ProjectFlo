"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
    Box,
    Typography,
    Divider,
    Chip,
    Avatar,
    TextField,
    Button,
    Alert,
    CircularProgress,
    Stack,
    Grid,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    InputAdornment,
    IconButton,
    Tooltip,
    Collapse,
    Snackbar,
    Switch,
    FormControlLabel,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import {
    Save as SaveIcon,
    Key as KeyIcon,
    PhoneOutlined as PhoneIcon,
    CameraAlt as CameraAltIcon,
    DevicesOther as DevicesIcon,
    ChevronRight as ChevronRightIcon,
    PersonOutlined as PersonOutlinedIcon,
    ShieldOutlined as ShieldOutlinedIcon,
    EmailOutlined as EmailOutlinedIcon,
} from "@mui/icons-material";
import { authApi, useAuth } from "@/features/platform/auth";
import { getUserInitials, getUserDisplayName } from "@/shared/types/user-mappers";

const ALERT_ROLES = ["Owner", "Admin", "Global Admin"];

function readApiMessage(error: unknown, fallback: string): string {
    if (!(error instanceof Error) || !error.message) return fallback;
    try {
        const parsed = JSON.parse(error.message) as { message?: string | string[] };
        if (Array.isArray(parsed.message)) return parsed.message.join(" ");
        if (typeof parsed.message === "string" && parsed.message) return parsed.message;
    } catch {
        // The client already threw a plain message.
    }
    return error.message || fallback;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface EditFormData {
    first_name?: string;
    last_name?: string;
    email?: string;
    phone_number?: string;
}

// ---------------------------------------------------------------------------
// ProfileSettings
// ---------------------------------------------------------------------------

type StudioSession = {
    id: number;
    user_agent: string | null;
    ip: string | null;
    last_used_at: string;
    current: boolean;
};

export default function ProfileSettings() {
    const { user: authUser, refreshAuth, logout } = useAuth();
    const router = useRouter();

    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [roleName, setRoleName] = useState("");

    // Form state — always-editable, single save
    const [editFormData, setEditFormData] = useState<EditFormData>({});
    const [originalData, setOriginalData] = useState<EditFormData>({});
    const [saving, setSaving] = useState(false);
    const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' });

    // Password change
    const [changePasswordDialog, setChangePasswordDialog] = useState(false);
    const [sessions, setSessions] = useState<StudioSession[]>([]);
    const [emailAlerts, setEmailAlerts] = useState(true);
    const [weeklyDigest, setWeeklyDigest] = useState(false);
    const [passwordForm, setPasswordForm] = useState({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
    });
    const [passwordSaving, setPasswordSaving] = useState(false);
    const [passwordError, setPasswordError] = useState<string | null>(null);

    // Track unsaved changes
    const hasChanges = JSON.stringify(editFormData) !== JSON.stringify(originalData);

    // ---- Data loading -------------------------------------------------------

    const loadProfile = useCallback(async () => {
        if (!authUser?.id) return;
        try {
            setLoading(true);
            setLoadError(null);
            const data = await authApi.getProfile();
            setRoleName(data.roles?.[0] || "");
            setEmailAlerts(data.email_alerts !== false);
            setWeeklyDigest(data.weekly_digest === true);
            const formValues: EditFormData = {
                first_name: data.first_name ?? "",
                last_name: data.last_name ?? "",
                email: data.email ?? "",
                phone_number: data.phone_number ?? "",
            };
            setEditFormData(formValues);
            setOriginalData(formValues);
            try {
                setSessions(await authApi.sessions());
            } catch {
                setSessions([]);
            }
        } catch {
            setLoadError("Failed to load your profile.");
        } finally {
            setLoading(false);
        }
    }, [authUser?.id]);

    useEffect(() => {
        loadProfile();
    }, [loadProfile]);

    // ---- Handlers -----------------------------------------------------------

    const handleFieldChange = (field: keyof EditFormData, value: string) => {
        setEditFormData((prev) => ({ ...prev, [field]: value }));
    };

    const handleSave = async () => {
        try {
            setSaving(true);
            const updated = await authApi.updateProfile({
                first_name: editFormData.first_name ?? "",
                last_name: editFormData.last_name ?? "",
                email: editFormData.email ?? "",
                phone_number: editFormData.phone_number ?? "",
            });
            const next: EditFormData = {
                first_name: updated.first_name ?? "",
                last_name: updated.last_name ?? "",
                email: updated.email ?? "",
                phone_number: updated.phone_number ?? "",
            };
            setEditFormData(next);
            setOriginalData(next);
            if (updated.roles?.[0]) setRoleName(updated.roles[0]);
            try { await refreshAuth(); } catch { /* header refresh is best-effort */ }
            setSnackbar({ open: true, message: 'Profile updated successfully!', severity: 'success' });
        } catch (error) {
            setSnackbar({ open: true, message: readApiMessage(error, 'Failed to save profile.'), severity: 'error' });
        } finally {
            setSaving(false);
        }
    };

    const openPasswordDialog = () => {
        setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        setPasswordError(null);
        setChangePasswordDialog(true);
    };

    const handlePasswordSave = async () => {
        if (passwordForm.newPassword.length < 8) {
            setPasswordError("Choose a password with at least 8 characters.");
            return;
        }
        if (passwordForm.newPassword !== passwordForm.confirmPassword) {
            setPasswordError("New password and confirmation do not match.");
            return;
        }
        try {
            setPasswordSaving(true);
            setPasswordError(null);
            await authApi.changePassword({
                currentPassword: passwordForm.currentPassword,
                newPassword: passwordForm.newPassword,
            });
            await logout();
            router.push("/login");
        } catch (error) {
            setPasswordError(readApiMessage(error, "Could not update the password."));
        } finally {
            setPasswordSaving(false);
        }
    };

    const handleDiscard = () => {
        setEditFormData({ ...originalData });
    };

    // ---- Render ------------------------------------------------------------

    if (loading) {
        return (
            <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
                <CircularProgress />
            </Box>
        );
    }

    if (loadError) {
        return (
            <Alert severity="error" sx={{ mb: 2 }}>
                {loadError}
            </Alert>
        );
    }

    const displayUser = {
        first_name: editFormData.first_name,
        last_name: editFormData.last_name,
        email: editFormData.email,
    };

    return (
        <>
            {/* ─── Profile Header ─── */}
            <Box
                sx={{
                    display: "flex",
                    alignItems: { xs: "flex-start", sm: "center" },
                    flexDirection: { xs: "column", sm: "row" },
                    gap: 2.5,
                    mb: 3,
                    p: 2.5,
                    borderRadius: 3,
                    bgcolor: (theme) => alpha(theme.palette.primary.main, 0.04),
                    border: 1,
                    borderColor: (theme) => alpha(theme.palette.primary.main, 0.1),
                }}
            >
                {/* Avatar */}
                <Box sx={{ position: "relative" }}>
                    <Avatar
                        sx={{
                            width: 60,
                            height: 60,
                            bgcolor: (theme) => alpha(theme.palette.primary.main, 0.15),
                            color: "primary.main",
                            fontSize: "1.3rem",
                            fontWeight: 700,
                            border: "2px solid",
                            borderColor: (theme) => alpha(theme.palette.primary.main, 0.3),
                        }}
                    >
                        {getUserInitials(displayUser)}
                    </Avatar>
                    <Tooltip title="Change photo" arrow>
                        <IconButton
                            size="small"
                            sx={{
                                position: "absolute",
                                bottom: -2,
                                right: -2,
                                bgcolor: "primary.main",
                                color: "white",
                                width: 24,
                                height: 24,
                                boxShadow: 2,
                                "&:hover": { bgcolor: "primary.dark" },
                            }}
                        >
                            <CameraAltIcon sx={{ fontSize: 12 }} />
                        </IconButton>
                    </Tooltip>
                </Box>

                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.25 }}>
                        <Typography variant="h6" fontWeight={700} sx={{ fontSize: "1.1rem" }}>
                            {getUserDisplayName(displayUser)}
                        </Typography>
                        <Chip
                            label={roleName || authUser?.roles?.[0] || "No Role"}
                            size="small"
                            sx={{
                                fontWeight: 600,
                                height: 22,
                                fontSize: "0.7rem",
                                bgcolor: (theme) => alpha(theme.palette.primary.main, 0.12),
                                color: "primary.main",
                            }}
                        />
                    </Box>
                    <Typography variant="body2" color="text.secondary">
                        {editFormData.email}
                    </Typography>
                </Box>

                {/* Save / Discard */}
                <Collapse in={hasChanges} orientation="horizontal">
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>
                        <Chip
                            label="Unsaved"
                            size="small"
                            color="warning"
                            sx={{ fontWeight: 600, height: 24, fontSize: "0.7rem" }}
                        />
                        <Button
                            variant="text"
                            onClick={handleDiscard}
                            disabled={saving}
                            size="small"
                            sx={{ minWidth: 0 }}
                        >
                            Discard
                        </Button>
                        <Button
                            variant="contained"
                            startIcon={saving ? <CircularProgress size={14} /> : <SaveIcon />}
                            onClick={handleSave}
                            disabled={saving}
                            size="small"
                            disableElevation
                            sx={{ fontWeight: 600, borderRadius: 2 }}
                        >
                            {saving ? "Saving…" : "Save"}
                        </Button>
                    </Box>
                </Collapse>
            </Box>

            {/* ─── Two-column layout ─── */}
            <Grid container spacing={3}>
                {/* LEFT COLUMN — form sections */}
                <Grid item xs={12}>
                    {/* Personal Information */}
                    <Box sx={{ mb: 3.5 }}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
                            <PersonOutlinedIcon sx={{ fontSize: 18, color: "primary.main" }} />
                            <Typography variant="subtitle2" fontWeight={700}>
                                Personal Information
                            </Typography>
                        </Box>

                        <Box
                            sx={{
                                p: 2.5,
                                borderRadius: 2.5,
                                border: 1,
                                borderColor: "divider",
                                bgcolor: (theme) => alpha(theme.palette.background.paper, 0.6),
                            }}
                        >
                            <Grid container spacing={2.5}>
                                <Grid item xs={12} sm={6}>
                                    <TextField
                                        label="First Name"
                                        value={editFormData.first_name || ""}
                                        onChange={(e) => handleFieldChange("first_name", e.target.value)}
                                        fullWidth
                                        size="small"
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <PersonOutlinedIcon sx={{ fontSize: 18, color: "text.disabled" }} />
                                                </InputAdornment>
                                            ),
                                        }}
                                        sx={{ "& .MuiOutlinedInput-root": { borderRadius: 2 } }}
                                    />
                                </Grid>
                                <Grid item xs={12} sm={6}>
                                    <TextField
                                        label="Last Name"
                                        value={editFormData.last_name || ""}
                                        onChange={(e) => handleFieldChange("last_name", e.target.value)}
                                        fullWidth
                                        size="small"
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <PersonOutlinedIcon sx={{ fontSize: 18, color: "text.disabled" }} />
                                                </InputAdornment>
                                            ),
                                        }}
                                        sx={{ "& .MuiOutlinedInput-root": { borderRadius: 2 } }}
                                    />
                                </Grid>
                                <Grid item xs={12} sm={6}>
                                    <TextField
                                        label="Email"
                                        value={editFormData.email || ""}
                                        onChange={(e) => handleFieldChange("email", e.target.value)}
                                        fullWidth
                                        size="small"
                                        type="email"
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <EmailOutlinedIcon sx={{ fontSize: 18, color: "text.disabled" }} />
                                                </InputAdornment>
                                            ),
                                        }}
                                        sx={{ "& .MuiOutlinedInput-root": { borderRadius: 2 } }}
                                    />
                                </Grid>
                                <Grid item xs={12} sm={6}>
                                    <TextField
                                        label="Phone Number"
                                        value={editFormData.phone_number || ""}
                                        onChange={(e) => handleFieldChange("phone_number", e.target.value)}
                                        fullWidth
                                        size="small"
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <PhoneIcon sx={{ fontSize: 18, color: "text.disabled" }} />
                                                </InputAdornment>
                                            ),
                                        }}
                                        sx={{ "& .MuiOutlinedInput-root": { borderRadius: 2 } }}
                                    />
                                </Grid>
                            </Grid>
                        </Box>
                    </Box>

                    {/* Account Security */}
                    <Box>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
                            <ShieldOutlinedIcon sx={{ fontSize: 18, color: "primary.main" }} />
                            <Typography variant="subtitle2" fontWeight={700}>
                                Security
                            </Typography>
                        </Box>

                        <Stack spacing={1.5}>
                            {/* Password */}
                            <Box
                                onClick={openPasswordDialog}
                                sx={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    px: 2.5,
                                    py: 2,
                                    borderRadius: 2.5,
                                    border: 1,
                                    borderColor: "divider",
                                    cursor: "pointer",
                                    transition: "all 0.2s ease",
                                    "&:hover": {
                                        borderColor: "primary.main",
                                        bgcolor: (theme) => alpha(theme.palette.primary.main, 0.04),
                                    },
                                }}
                            >
                                <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                                    <Box
                                        sx={{
                                            width: 38,
                                            height: 38,
                                            borderRadius: 2,
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            bgcolor: (theme) => alpha(theme.palette.primary.main, 0.1),
                                        }}
                                    >
                                        <KeyIcon sx={{ fontSize: 20, color: "primary.main" }} />
                                    </Box>
                                    <Box>
                                        <Typography variant="body2" fontWeight={600}>
                                            Password
                                        </Typography>
                                        <Typography variant="caption" color="text.secondary">
                                            Change the password for this account
                                        </Typography>
                                    </Box>
                                </Box>
                                <ChevronRightIcon sx={{ fontSize: 20, color: "text.disabled" }} />
                            </Box>

                            {ALERT_ROLES.includes(roleName) && (
                                <Box sx={{ px: 2.5, py: 2, borderRadius: 2.5, border: 1, borderColor: "divider" }}>
                                    <Typography variant="body2" fontWeight={600} sx={{ mb: 0.5 }}>Studio alerts</Typography>
                                    <FormControlLabel
                                        control={
                                            <Switch
                                                checked={emailAlerts}
                                                onChange={async (_event, checked) => {
                                                    setEmailAlerts(checked);
                                                    await authApi.updateProfile({ email_alerts: checked });
                                                }}
                                            />
                                        }
                                        label="Email me when a couple acts"
                                    />
                                    <FormControlLabel
                                        control={
                                            <Switch
                                                checked={weeklyDigest}
                                                onChange={async (_event, checked) => {
                                                    setWeeklyDigest(checked);
                                                    await authApi.updateProfile({ weekly_digest: checked });
                                                }}
                                            />
                                        }
                                        label="Monday digest"
                                    />
                                    <Typography variant="caption" color="text.secondary" display="block">
                                        The Monday email stays off until you turn it on. Inquiry mail is on until you turn it off.
                                    </Typography>
                                </Box>
                            )}

                            <Box sx={{ px: 2.5, py: 2, borderRadius: 2.5, border: 1, borderColor: "divider" }}>
                                <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: sessions.length ? 1.5 : 0 }}>
                                    <Box
                                        sx={{
                                            width: 38,
                                            height: 38,
                                            borderRadius: 2,
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            bgcolor: (theme) => alpha(theme.palette.primary.main, 0.1),
                                        }}
                                    >
                                        <DevicesIcon sx={{ fontSize: 20, color: "primary.main" }} />
                                    </Box>
                                    <Box>
                                        <Typography variant="body2" fontWeight={600}>Active Sessions</Typography>
                                        <Typography variant="caption" color="text.secondary">
                                            {sessions.length ? "Revoke a device that should no longer stay signed in." : "This browser is the only session."}
                                        </Typography>
                                    </Box>
                                </Box>
                                <Stack spacing={1}>
                                    {sessions.map((session) => (
                                        <Box key={session.id} sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                                            <Box sx={{ minWidth: 0 }}>
                                                <Typography variant="body2" noWrap>
                                                    {session.user_agent || "Unknown device"}
                                                </Typography>
                                                <Typography variant="caption" color="text.secondary">
                                                    {session.current ? "This device" : `Last used ${new Date(session.last_used_at).toLocaleString("en-GB")}`}
                                                </Typography>
                                            </Box>
                                            <Button
                                                size="small"
                                                disabled={session.current}
                                                onClick={async () => {
                                                    await authApi.revokeSession(session.id);
                                                    setSessions(await authApi.sessions());
                                                }}
                                            >
                                                {session.current ? "Current" : "Revoke"}
                                            </Button>
                                        </Box>
                                    ))}
                                </Stack>
                            </Box>
                        </Stack>
                    </Box>
                </Grid>
            </Grid>

            {/* ─── Change Password Dialog ─── */}
            <Dialog
                open={changePasswordDialog}
                onClose={() => setChangePasswordDialog(false)}
                maxWidth="sm"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ pb: 1 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                        <Avatar sx={{ width: 36, height: 36, bgcolor: (theme) => alpha(theme.palette.primary.main, 0.1) }}>
                            <KeyIcon sx={{ fontSize: 18, color: "primary.main" }} />
                        </Avatar>
                        <Box>
                            <Typography variant="subtitle1" fontWeight={700}>Change Password</Typography>
                            <Typography variant="caption" color="text.secondary">
                                Choose a strong password with at least 8 characters
                            </Typography>
                        </Box>
                    </Box>
                </DialogTitle>
                <Divider />
                <DialogContent sx={{ pt: 3 }}>
                    {passwordError && (
                        <Alert severity="error" sx={{ mb: 2 }}>
                            {passwordError}
                        </Alert>
                    )}
                    <Stack spacing={2.5}>
                        <TextField
                            label="Current Password"
                            type="password"
                            value={passwordForm.currentPassword}
                            onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                            fullWidth
                            size="small"
                        />
                        <TextField
                            label="New Password"
                            type="password"
                            value={passwordForm.newPassword}
                            onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                            fullWidth
                            size="small"
                        />
                        <TextField
                            label="Confirm New Password"
                            type="password"
                            value={passwordForm.confirmPassword}
                            onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                            fullWidth
                            size="small"
                        />
                    </Stack>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2.5 }}>
                    <Button onClick={() => setChangePasswordDialog(false)} disabled={passwordSaving} sx={{ borderRadius: 2 }}>
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        disableElevation
                        onClick={handlePasswordSave}
                        disabled={passwordSaving}
                        sx={{ borderRadius: 2, fontWeight: 600 }}
                    >
                        {passwordSaving ? "Updating…" : "Update Password"}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Snackbar */}
            <Snackbar
                open={snackbar.open}
                autoHideDuration={4000}
                onClose={() => setSnackbar((p) => ({ ...p, open: false }))}
                anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
            >
                <Alert
                    onClose={() => setSnackbar((p) => ({ ...p, open: false }))}
                    severity={snackbar.severity}
                    variant="filled"
                    sx={{ width: "100%", borderRadius: 2 }}
                >
                    {snackbar.message}
                </Alert>
            </Snackbar>
        </>
    );
}
