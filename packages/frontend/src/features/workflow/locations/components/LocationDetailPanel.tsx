'use client';

import React, { Suspense, lazy, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Box, Button, CircularProgress, IconButton, Snackbar, TextField, Typography } from '@mui/material';
import {
    LocationOn as LocationIcon,
    Delete as DeleteIcon,
    Add as AddIcon,
    People as PeopleIcon,
} from '@mui/icons-material';
import AddressAutocomplete, {
    type AddressResult,
    type AddressAutocompleteColors,
} from '@/shared/ui/AddressAutocomplete/AddressAutocomplete';
import type { LocationSpace, LocationsLibrary } from '../types';
import { useLocationDetail } from '../hooks/useLocationDetail';
import { locationsApi } from '../api';
import { getApiBaseUrl } from '@/shared/api/client/request';
import { LocationSpaceCard } from './LocationSpaceCard';
import { LocationSpaceDrawer } from './LocationSpaceDrawer';

const LocationsMap = lazy(() =>
    import('./LocationsMap').then((mod) => ({ default: mod.LocationsMap })),
);

const AUTOCOMPLETE_COLORS: AddressAutocompleteColors = {
    bg: 'rgba(255,255,255,0.02)',
    card: 'rgba(255,255,255,0.04)',
    text: '#e0e0e0',
    muted: '#9e9e9e',
    accent: '#10b981',
    border: 'rgba(255,255,255,0.08)',
};

const QUIET_FIELD = {
    '& .MuiInputBase-root': { fontSize: '0.78rem', color: 'rgba(255,255,255,0.85)' },
    '& .MuiOutlinedInput-notchedOutline': { borderColor: 'transparent' },
    '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.1)' },
    '& .Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#10b981' },
    '& .MuiInputBase-input': { py: 0.55, px: 0.75 },
};

interface LocationDetailPanelProps {
    locationId: number;
    highlightedId?: number | null;
    locations?: LocationsLibrary[];
    onDelete?: (loc: LocationsLibrary) => void;
}

export function LocationDetailPanel({
    locationId,
    highlightedId,
    locations,
    onDelete,
}: LocationDetailPanelProps) {
    const {
        location,
        locationForm,
        setLocationForm,
        loading,
        snackbarOpen,
        setSnackbarOpen,
        handleSaveLocation,
        createSpace,
        updateSpace,
        deleteSpace,
        spaceSaving,
    } = useLocationDetail(locationId);

    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editingSpace, setEditingSpace] = useState<LocationSpace | null>(null);

    if (loading) {
        return (
            <Box sx={{
                border: '1px solid rgba(255,255,255,0.08)', borderRadius: 2.5,
                bgcolor: 'rgba(255,255,255,0.01)', py: 6, display: 'flex', justifyContent: 'center',
                height: '100%',
            }}>
                <CircularProgress size={20} />
            </Box>
        );
    }

    if (!location) return null;

    const spaces = location.spaces ?? [];

    const update = (key: keyof LocationsLibrary, val: string | number | undefined) =>
        setLocationForm({ ...locationForm, [key]: val });

    const save = (override?: Partial<LocationsLibrary>) => handleSaveLocation(override);

    const openCreate = () => {
        setEditingSpace(null);
        setDrawerOpen(true);
    };

    const openEdit = (space: LocationSpace) => {
        setEditingSpace(space);
        setDrawerOpen(true);
    };

    const closeDrawer = () => {
        setDrawerOpen(false);
        setEditingSpace(null);
    };

    const handleSpaceSave = async (payload: Partial<LocationSpace> & { name: string }) => {
        if (editingSpace) {
            await updateSpace(editingSpace.id, payload);
        } else {
            await createSpace(payload);
        }
        closeDrawer();
    };

    const handleSpaceDelete = async () => {
        if (!editingSpace) return;
        await deleteSpace(editingSpace.id);
        closeDrawer();
    };

    return (
        <Box
            sx={{
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 2.5,
                bgcolor: 'rgba(255,255,255,0.01)',
                overflow: 'hidden',
                height: '100%',
                maxHeight: 'calc(100vh - 120px)',
                display: 'flex',
                flexDirection: 'column',
            }}
        >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1.1, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <LocationIcon sx={{ fontSize: 16, color: '#10b981' }} />
                <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: 'rgba(255,255,255,0.88)', flex: 1, minWidth: 0 }} noWrap>
                    {location.name}
                </Typography>
                {onDelete ? (
                    <IconButton
                        size="small"
                        onClick={() => onDelete(location)}
                        sx={{ p: 0.5, color: 'rgba(255,255,255,0.2)', '&:hover': { color: '#ef4444' } }}
                    >
                        <DeleteIcon sx={{ fontSize: 14 }} />
                    </IconButton>
                ) : null}
            </Box>

            <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
                <Suspense fallback={<Box sx={{ height: 140, bgcolor: 'rgba(255,255,255,0.02)' }} />}>
                    <LocationsMap
                        locations={locations ?? [location]}
                        highlightedId={highlightedId ?? locationId}
                        height={140}
                    />
                </Suspense>

                <StudioPhoto locationId={locationId} location={location} onUploaded={(updated) => setLocationForm(updated)} />

                <Box sx={{ px: 1.75, pt: 1.25, pb: 1.5 }}>
                    <TextField
                        fullWidth
                        size="small"
                        value={locationForm.name ?? ''}
                        onChange={(e) => update('name', e.target.value)}
                        onBlur={() => save()}
                        placeholder="Venue name"
                        sx={{
                            mb: 0.75,
                            '& .MuiInputBase-root': { fontSize: '0.95rem', fontWeight: 700, color: 'rgba(255,255,255,0.92)' },
                            '& .MuiOutlinedInput-notchedOutline': { borderColor: 'transparent' },
                            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.1)' },
                            '& .Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#10b981' },
                            '& .MuiInputBase-input': { py: 0.4, px: 0.5 },
                        }}
                    />

                    <AddressAutocomplete
                        key={`panel-addr-${locationId}`}
                        value=""
                        placeholder="Search address…"
                        colors={AUTOCOMPLETE_COLORS}
                        onSelect={(result: AddressResult | null) => {
                            if (!result) return;
                            const updated: Partial<LocationsLibrary> = {
                                ...locationForm,
                                name: result.name || locationForm.name || '',
                                address_line1: result.street || result.display_name.split(',')[0] || '',
                                city: result.city || '',
                                state: result.county || '',
                                postal_code: result.postcode || '',
                                country: result.country || '',
                                lat: result.lat,
                                lng: result.lng,
                                precision: 'EXACT',
                            };
                            setLocationForm(updated);
                            save(updated);
                        }}
                    />

                    <Box sx={{ mt: 0.5 }}>
                        <TextField
                            fullWidth
                            size="small"
                            placeholder="Street"
                            value={locationForm.address_line1 ?? ''}
                            onChange={(e) => update('address_line1', e.target.value)}
                            onBlur={() => save()}
                            sx={QUIET_FIELD}
                        />
                        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 88px', gap: 0.5 }}>
                            <TextField
                                size="small"
                                placeholder="City"
                                value={locationForm.city ?? ''}
                                onChange={(e) => update('city', e.target.value)}
                                onBlur={() => save()}
                                sx={QUIET_FIELD}
                            />
                            <TextField
                                size="small"
                                placeholder="Postcode"
                                value={locationForm.postal_code ?? ''}
                                onChange={(e) => update('postal_code', e.target.value)}
                                onBlur={() => save()}
                                sx={QUIET_FIELD}
                            />
                        </Box>
                    </Box>

                    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 0.5, mt: 0.75 }}>
                        <TextField
                            size="small"
                            placeholder="Contact"
                            value={locationForm.contact_name ?? ''}
                            onChange={(e) => update('contact_name', e.target.value)}
                            onBlur={() => save()}
                            sx={QUIET_FIELD}
                        />
                        <TextField
                            size="small"
                            placeholder="Phone"
                            value={locationForm.contact_phone ?? ''}
                            onChange={(e) => update('contact_phone', e.target.value)}
                            onBlur={() => save()}
                            sx={QUIET_FIELD}
                        />
                        <TextField
                            size="small"
                            placeholder="Email"
                            value={locationForm.contact_email ?? ''}
                            onChange={(e) => update('contact_email', e.target.value)}
                            onBlur={() => save()}
                            sx={QUIET_FIELD}
                        />
                    </Box>

                    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, mt: 1.1, px: 0.5 }}>
                        <PeopleIcon sx={{ fontSize: 13, color: 'rgba(16,185,129,0.7)', position: 'relative', top: 1 }} />
                        <TextField
                            size="small"
                            type="number"
                            placeholder="—"
                            value={locationForm.capacity ?? ''}
                            onChange={(e) => update('capacity', e.target.value === '' ? undefined : Number(e.target.value))}
                            onBlur={() => save()}
                            sx={{
                                width: 72,
                                '& .MuiInputBase-root': { fontSize: '1.05rem', fontWeight: 800, color: 'rgba(255,255,255,0.92)' },
                                '& .MuiOutlinedInput-notchedOutline': { borderColor: 'transparent' },
                                '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.1)' },
                                '& .Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#10b981' },
                                '& .MuiInputBase-input': { py: 0, px: 0.25 },
                            }}
                        />
                        <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.35)' }}>
                            capacity
                        </Typography>
                    </Box>
                </Box>

                <Box sx={{ px: 1.75, pb: 1.75, pt: 0.5, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', mb: 0.9 }}>
                        <Typography sx={{ fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.32)', flex: 1 }}>
                            Rooms
                        </Typography>
                        <Button
                            size="small"
                            startIcon={<AddIcon sx={{ fontSize: 14 }} />}
                            onClick={openCreate}
                            sx={{
                                textTransform: 'none',
                                fontSize: '0.7rem',
                                minWidth: 0,
                                px: 0.75,
                                color: '#6ee7b7',
                            }}
                        >
                            Add room
                        </Button>
                    </Box>

                    {spaces.length === 0 ? (
                        <Typography sx={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.32)', py: 0.5 }}>
                            No rooms yet. Add ceremony, reception, or prep spaces here.
                        </Typography>
                    ) : (
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.65 }}>
                            {spaces.map((space) => (
                                <LocationSpaceCard
                                    key={space.id}
                                    space={space}
                                    onClick={() => openEdit(space)}
                                />
                            ))}
                        </Box>
                    )}
                </Box>
            </Box>

            <LocationSpaceDrawer
                open={drawerOpen}
                space={editingSpace}
                saving={spaceSaving}
                onClose={closeDrawer}
                onSave={handleSpaceSave}
                onDelete={editingSpace ? handleSpaceDelete : undefined}
            />

            <Snackbar
                open={snackbarOpen}
                autoHideDuration={1500}
                onClose={() => setSnackbarOpen(false)}
                message="Saved"
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            />
        </Box>
    );
}

function StudioPhoto({
    locationId,
    location,
    onUploaded,
}: {
    locationId: number;
    location: LocationsLibrary;
    onUploaded: (location: LocationsLibrary) => void;
}) {
    const queryClient = useQueryClient();
    const [author, setAuthor] = useState(location.photo_author || '');
    const [permission, setPermission] = useState(false);
    const [error, setError] = useState('');
    const src = location.photo_url
        ? (location.photo_url.startsWith('http') ? location.photo_url : `${getApiBaseUrl()}${location.photo_url}`)
        : null;
    return (
        <Box sx={{ px: 1.75, pt: 1.25 }}>
            {src ? (
                <Box component="img" src={src} alt={location.name} sx={{ width: '100%', maxHeight: 160, objectFit: 'cover', borderRadius: 1.5 }} />
            ) : (
                <Box sx={{ height: 88, borderRadius: 1.5, border: '1px dashed rgba(255,255,255,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Typography sx={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.4)' }}>No photograph yet</Typography>
                </Box>
            )}
            {location.photo_license && (
                <Typography sx={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.45)', mt: 0.5 }}>
                    {location.photo_author} · {location.photo_license}
                </Typography>
            )}
            <TextField size="small" fullWidth placeholder="Photographer or source" value={author} onChange={(event) => setAuthor(event.target.value)} sx={{ mt: 1 }} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75 }}>
                <input type="checkbox" checked={permission} onChange={(event) => setPermission(event.target.checked)} aria-label="Permission to use this photograph" />
                <Typography sx={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)' }}>I have permission to store this photograph.</Typography>
            </Box>
            <Button size="small" variant="outlined" sx={{ mt: 0.75 }} disabled={!permission} component="label">
                Upload studio photograph
                <input
                    hidden
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={async (event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (!file || !permission) return;
                        setError('');
                        try {
                            const saved = await locationsApi.uploadPhoto(locationId, file, author || 'Studio');
                            onUploaded(saved);
                            await queryClient.invalidateQueries({ queryKey: ['locations', 'detail', locationId] });
                        } catch {
                            setError('The photograph was not saved.');
                        }
                    }}
                />
            </Button>
            {error && <Typography sx={{ color: '#f59e0b', fontSize: '0.72rem', mt: 0.5 }}>{error}</Typography>}
        </Box>
    );
}
