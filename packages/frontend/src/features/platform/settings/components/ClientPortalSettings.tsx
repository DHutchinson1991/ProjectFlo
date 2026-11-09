"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
    Box,
    Typography,
    Button,
    Stack,
    Alert,
    CircularProgress,
    TextField,
} from "@mui/material";
import { Save as SaveIcon } from "@mui/icons-material";
import { settingsApi } from "@/features/platform/settings/api";
import { brandsApi } from "@/features/platform/brand/api";
import { useBrand } from "@/features/platform/brand";
import type { WelcomeSettings } from "@/features/platform/brand/types";

export default function ClientPortalSettings() {
    const { currentBrand } = useBrand();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [welcome, setWelcome] = useState<WelcomeSettings | null>(null);
    const [logoUrl, setLogoUrl] = useState("");
    const [headline, setHeadline] = useState("");

    const load = useCallback(async () => {
        if (!currentBrand?.id) return;
        try {
            setLoading(true);
            setError(null);
            const [brand, settings] = await Promise.all([
                brandsApi.getById(currentBrand.id),
                settingsApi.getWelcomeSettings(currentBrand.id).catch(() => null),
            ]);
            setLogoUrl(brand.logo_url || "");
            setWelcome(settings);
            setHeadline(settings?.headline || "");
        } catch {
            setError("Failed to load the portal settings.");
        } finally {
            setLoading(false);
        }
    }, [currentBrand?.id]);

    useEffect(() => {
        load();
    }, [load]);

    const save = async () => {
        if (!currentBrand?.id || !welcome) return;
        setSaving(true);
        setError(null);
        try {
            await brandsApi.update(currentBrand.id, { logo_url: logoUrl });
            const saved = await settingsApi.saveWelcomeSettings(currentBrand.id, {
                ...welcome,
                headline,
            });
            setWelcome(saved);
            setSuccess("Portal settings saved");
        } catch {
            setError("Failed to save the portal settings.");
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}><CircularProgress /></Box>;
    }

    return (
        <Box>
            <Box sx={{ mb: 3 }}>
                <Typography variant="h5" fontWeight={700} sx={{ mb: 0.5 }}>Client Portal</Typography>
                <Typography variant="body2" color="text.secondary">
                    The logo and welcome line the couple sees on the public form.
                </Typography>
            </Box>
            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
            <Stack spacing={2} sx={{ maxWidth: 560 }}>
                {logoUrl.trim() && (
                    <Box
                        component="img"
                        src={logoUrl}
                        alt="Studio logo"
                        sx={{ maxWidth: 180, maxHeight: 72, objectFit: "contain", alignSelf: "flex-start" }}
                    />
                )}
                <TextField
                    label="Logo URL"
                    value={logoUrl}
                    onChange={(event) => setLogoUrl(event.target.value)}
                    fullWidth
                />
                <TextField
                    label="Welcome headline"
                    value={headline}
                    placeholder="Your film starts here"
                    onChange={(event) => setHeadline(event.target.value)}
                    fullWidth
                />
                <Box>
                    <Button
                        variant="contained"
                        startIcon={saving ? <CircularProgress size={14} /> : <SaveIcon />}
                        onClick={save}
                        disabled={saving || !welcome}
                    >
                        {saving ? "Saving…" : "Save"}
                    </Button>
                </Box>
            </Stack>
        </Box>
    );
}
