'use client';

import React, { useEffect, useState } from 'react';
import {
    Box,
    Button,
    Drawer,
    FormControl,
    IconButton,
    InputLabel,
    MenuItem,
    Select,
    TextField,
    Typography,
} from '@mui/material';
import { Close as CloseIcon, Delete as DeleteIcon } from '@mui/icons-material';
import type { LocationSpace } from '../types';

type IndoorOutdoor = NonNullable<LocationSpace['indoor_outdoor']>;
type NaturalLight = NonNullable<LocationSpace['natural_light']>;

export type SpaceDraft = {
    name: string;
    space_type: string;
    capacity: string;
    indoor_outdoor: IndoorOutdoor | '';
    natural_light: NaturalLight | '';
    description: string;
    key_features: string;
};

const EMPTY_DRAFT: SpaceDraft = {
    name: '',
    space_type: '',
    capacity: '',
    indoor_outdoor: '',
    natural_light: '',
    description: '',
    key_features: '',
};

const SPACE_TYPES = [
    'Ceremony Area',
    'Reception Hall',
    'Bridal Suite',
    'Outdoor Space',
    'Private Room',
    'Chapel',
    'Garden',
    'Terrace',
    'Library',
    'Lounge',
];

const FIELD_SX = {
    '& .MuiInputBase-root': { fontSize: '0.8rem', color: '#e8e8e8' },
    '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.1)' },
    '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.2)' },
    '& .Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#10b981' },
    '& .MuiInputLabel-root': { fontSize: '0.75rem', color: 'rgba(255,255,255,0.4)' },
};

interface LocationSpaceDrawerProps {
    open: boolean;
    space: LocationSpace | null;
    saving: boolean;
    onClose: () => void;
    onSave: (payload: Partial<LocationSpace> & { name: string }) => Promise<void>;
    onDelete?: () => Promise<void>;
}

export function LocationSpaceDrawer({
    open,
    space,
    saving,
    onClose,
    onSave,
    onDelete,
}: LocationSpaceDrawerProps) {
    const [draft, setDraft] = useState<SpaceDraft>(EMPTY_DRAFT);

    useEffect(() => {
        if (!open) return;
        if (!space) {
            setDraft(EMPTY_DRAFT);
            return;
        }
        setDraft({
            name: space.name ?? '',
            space_type: space.space_type ?? '',
            capacity: space.capacity != null ? String(space.capacity) : '',
            indoor_outdoor: space.indoor_outdoor ?? '',
            natural_light: space.natural_light ?? '',
            description: space.description ?? '',
            key_features: space.key_features ?? '',
        });
    }, [open, space]);

    const set = <K extends keyof SpaceDraft>(key: K, value: SpaceDraft[K]) =>
        setDraft((prev) => ({ ...prev, [key]: value }));

    const handleSave = async () => {
        const name = draft.name.trim();
        if (!name) return;
        await onSave({
            name,
            space_type: draft.space_type.trim() || null,
            capacity: draft.capacity === '' ? null : Number(draft.capacity),
            indoor_outdoor: draft.indoor_outdoor || null,
            natural_light: draft.natural_light || null,
            description: draft.description.trim() || null,
            key_features: draft.key_features.trim() || null,
        });
    };

    const handleDelete = async () => {
        if (!onDelete) return;
        if (!window.confirm(`Delete "${draft.name || 'this room'}"?`)) return;
        await onDelete();
    };

    const typeOptions = draft.space_type && !SPACE_TYPES.includes(draft.space_type)
        ? [draft.space_type, ...SPACE_TYPES]
        : SPACE_TYPES;

    return (
        <Drawer
            anchor="right"
            open={open}
            onClose={onClose}
            PaperProps={{
                sx: {
                    width: { xs: '100%', sm: 420 },
                    bgcolor: '#12141c',
                    backgroundImage: 'none',
                    borderLeft: '1px solid rgba(16,185,129,0.16)',
                },
            }}
        >
            <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                <Box sx={{
                    display: 'flex', alignItems: 'center', gap: 1,
                    px: 2.25, py: 1.5,
                    borderBottom: '1px solid rgba(255,255,255,0.06)',
                }}>
                    <Typography sx={{ flex: 1, fontSize: '0.95rem', fontWeight: 750, color: 'rgba(255,255,255,0.92)' }}>
                        {space ? 'Edit room' : 'Add room'}
                    </Typography>
                    <IconButton size="small" onClick={onClose} sx={{ color: 'rgba(255,255,255,0.4)' }}>
                        <CloseIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                </Box>

                <Box sx={{ flex: 1, overflow: 'auto', px: 2.25, py: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                    <TextField
                        size="small"
                        label="Name"
                        value={draft.name}
                        onChange={(e) => set('name', e.target.value)}
                        fullWidth
                        autoFocus
                        sx={FIELD_SX}
                    />
                    <FormControl size="small" fullWidth sx={FIELD_SX}>
                        <InputLabel>Type</InputLabel>
                        <Select
                            label="Type"
                            value={draft.space_type}
                            onChange={(e) => set('space_type', e.target.value)}
                        >
                            <MenuItem value=""><em>None</em></MenuItem>
                            {typeOptions.map((type) => (
                                <MenuItem key={type} value={type}>{type}</MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    <TextField
                        size="small"
                        label="Capacity"
                        type="number"
                        value={draft.capacity}
                        onChange={(e) => set('capacity', e.target.value)}
                        fullWidth
                        sx={FIELD_SX}
                    />
                    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                        <FormControl size="small" fullWidth sx={FIELD_SX}>
                            <InputLabel>Indoor / outdoor</InputLabel>
                            <Select
                                label="Indoor / outdoor"
                                value={draft.indoor_outdoor}
                                onChange={(e) => set('indoor_outdoor', e.target.value as IndoorOutdoor | '')}
                            >
                                <MenuItem value=""><em>Unset</em></MenuItem>
                                <MenuItem value="INDOOR">Indoor</MenuItem>
                                <MenuItem value="OUTDOOR">Outdoor</MenuItem>
                                <MenuItem value="PARTIALLY_COVERED">Covered</MenuItem>
                            </Select>
                        </FormControl>
                        <FormControl size="small" fullWidth sx={FIELD_SX}>
                            <InputLabel>Light</InputLabel>
                            <Select
                                label="Light"
                                value={draft.natural_light}
                                onChange={(e) => set('natural_light', e.target.value as NaturalLight | '')}
                            >
                                <MenuItem value=""><em>Unset</em></MenuItem>
                                <MenuItem value="ABUNDANT">Abundant</MenuItem>
                                <MenuItem value="MODERATE">Moderate</MenuItem>
                                <MenuItem value="LOW">Low</MenuItem>
                                <MenuItem value="NONE">None</MenuItem>
                            </Select>
                        </FormControl>
                    </Box>
                    <TextField
                        size="small"
                        label="Description"
                        value={draft.description}
                        onChange={(e) => set('description', e.target.value)}
                        fullWidth
                        multiline
                        minRows={3}
                        sx={FIELD_SX}
                    />
                    <TextField
                        size="small"
                        label="Key features"
                        value={draft.key_features}
                        onChange={(e) => set('key_features', e.target.value)}
                        fullWidth
                        multiline
                        minRows={2}
                        sx={FIELD_SX}
                    />
                </Box>

                <Box sx={{
                    display: 'flex', alignItems: 'center', gap: 1,
                    px: 2.25, py: 1.5,
                    borderTop: '1px solid rgba(255,255,255,0.06)',
                }}>
                    {onDelete ? (
                        <Button
                            size="small"
                            color="error"
                            startIcon={<DeleteIcon sx={{ fontSize: 15 }} />}
                            disabled={saving}
                            onClick={handleDelete}
                            sx={{ textTransform: 'none', mr: 'auto' }}
                        >
                            Delete
                        </Button>
                    ) : (
                        <Box sx={{ flex: 1 }} />
                    )}
                    <Button size="small" onClick={onClose} sx={{ textTransform: 'none', color: 'rgba(255,255,255,0.5)' }}>
                        Cancel
                    </Button>
                    <Button
                        size="small"
                        variant="contained"
                        disabled={saving || !draft.name.trim()}
                        onClick={handleSave}
                        sx={{ textTransform: 'none', bgcolor: '#10b981', '&:hover': { bgcolor: '#059669' } }}
                    >
                        {space ? 'Save' : 'Add room'}
                    </Button>
                </Box>
            </Box>
        </Drawer>
    );
}
