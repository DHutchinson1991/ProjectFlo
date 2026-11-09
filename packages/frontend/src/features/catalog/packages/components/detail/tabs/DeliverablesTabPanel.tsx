'use client';

import React, { useState } from 'react';
import { Box, Button, IconButton, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { servicePackagesApi, type PackageDeliverableRecord } from '../../../api/service-packages.api';
import { tabPanelPadding } from '../detail-tokens';

interface DeliverablesTabPanelProps {
    packageId: number;
    rows: PackageDeliverableRecord[];
    onChange: (rows: PackageDeliverableRecord[]) => void;
}

export function DeliverablesTabPanel({ packageId, rows, onChange }: DeliverablesTabPanelProps) {
    const [name, setName] = useState('');
    const [price, setPrice] = useState('');
    const [saving, setSaving] = useState(false);

    const addRow = async () => {
        const trimmed = name.trim();
        if (!trimmed || saving) return;
        setSaving(true);
        try {
            const created = await servicePackagesApi.deliverables.create(packageId, {
                name: trimmed,
                price: Number(price) || 0,
            });
            onChange([...rows, { ...created, price: Number(created.price) }]);
            setName('');
            setPrice('');
        } finally {
            setSaving(false);
        }
    };

    const saveRow = async (row: PackageDeliverableRecord, patch: { name?: string; price?: number }) => {
        const updated = await servicePackagesApi.deliverables.update(packageId, row.id, patch);
        onChange(rows.map((item) => item.id === row.id ? { ...updated, price: Number(updated.price) } : item));
    };

    const removeRow = async (row: PackageDeliverableRecord) => {
        await servicePackagesApi.deliverables.remove(packageId, row.id);
        onChange(rows.filter((item) => item.id !== row.id));
    };

    return (
        <Box sx={{ ...tabPanelPadding, display: 'flex', flexDirection: 'column', gap: 1.5, maxWidth: 720 }}>
            <Box>
                <Typography sx={{ color: '#f1f5f9', fontWeight: 700, fontSize: '0.95rem' }}>Deliverables</Typography>
                <Typography sx={{ color: '#64748b', fontSize: '0.78rem', mt: 0.5 }}>
                    Named promises on the offer. Their prices are part of the pre-tax total. Removing a row does not delete the film.
                </Typography>
            </Box>

            {rows.length === 0 && (
                <Typography sx={{ color: '#64748b', fontSize: '0.82rem' }}>
                    No deliverables yet. Films already on the package appear here once, and you can add USB, RAW, or any other promise.
                </Typography>
            )}

            {rows.map((row) => (
                <Box key={row.id} sx={{ display: 'grid', gridTemplateColumns: '1fr 140px 40px', gap: 1, alignItems: 'center' }}>
                    <TextField
                        size="small"
                        value={row.name}
                        onChange={(event) => onChange(rows.map((item) => item.id === row.id ? { ...item, name: event.target.value } : item))}
                        onBlur={() => { if (row.name.trim()) void saveRow(row, { name: row.name.trim() }); }}
                        sx={fieldSx}
                    />
                    <TextField
                        size="small"
                        type="number"
                        value={row.price}
                        onChange={(event) => onChange(rows.map((item) => item.id === row.id ? { ...item, price: Number(event.target.value) } : item))}
                        onBlur={() => void saveRow(row, { price: Number(row.price) || 0 })}
                        sx={fieldSx}
                    />
                    <IconButton size="small" onClick={() => void removeRow(row)} sx={{ color: '#64748b', '&:hover': { color: '#f87171' } }}>
                        <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                </Box>
            ))}

            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 140px auto', gap: 1, alignItems: 'center', mt: 1 }}>
                <TextField
                    size="small"
                    placeholder="Highlight film, RAW, USB…"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    sx={fieldSx}
                />
                <TextField
                    size="small"
                    type="number"
                    placeholder="Price"
                    value={price}
                    onChange={(event) => setPrice(event.target.value)}
                    sx={fieldSx}
                />
                <Button
                    startIcon={<AddIcon />}
                    onClick={() => void addRow()}
                    disabled={!name.trim() || saving}
                    sx={{ textTransform: 'none', color: '#e2e8f0' }}
                >
                    Add
                </Button>
            </Box>
        </Box>
    );
}

const fieldSx = {
    '& .MuiOutlinedInput-root': {
        color: '#e2e8f0',
        fontSize: '0.85rem',
        '& fieldset': { borderColor: 'rgba(148,163,184,0.2)' },
    },
    '& .MuiInputBase-input': { color: '#e2e8f0' },
};
