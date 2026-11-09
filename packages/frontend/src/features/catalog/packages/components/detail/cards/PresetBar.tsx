'use client';

import React, { useState } from 'react';
import { Box, Button, Checkbox, FormControlLabel, MenuItem, TextField } from '@mui/material';

export interface PresetOption {
    id: number;
    name: string;
    is_default: boolean;
}

interface PresetBarProps {
    presets: PresetOption[];
    busy?: boolean;
    onApply: (presetId: number) => void;
    onSave: (name: string, isDefault: boolean) => void;
    onMakeDefault: (presetId: number) => void;
}

export function PresetBar({ presets, busy, onApply, onSave, onMakeDefault }: PresetBarProps) {
    const [presetId, setPresetId] = useState<number | ''>('');
    const [name, setName] = useState('');
    const [isDefault, setIsDefault] = useState(false);

    return (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: 1.5 }}>
            <TextField
                select
                size="small"
                value={presetId}
                onChange={(event) => setPresetId(event.target.value === '' ? '' : Number(event.target.value))}
                disabled={busy || presets.length === 0}
                sx={{ minWidth: 180, '& .MuiInputBase-input': { fontSize: '0.75rem', color: '#e2e8f0' } }}
                SelectProps={{ displayEmpty: true }}
            >
                <MenuItem value="">{presets.length === 0 ? 'No presets' : 'Choose a preset'}</MenuItem>
                {presets.map((preset) => (
                    <MenuItem key={preset.id} value={preset.id}>
                        {preset.name}{preset.is_default ? ' · default' : ''}
                    </MenuItem>
                ))}
            </TextField>
            <Button
                size="small"
                disabled={busy || presetId === ''}
                onClick={() => { if (presetId !== '') onApply(presetId); }}
                sx={{ textTransform: 'none', fontSize: '0.72rem' }}
            >
                Apply
            </Button>
            <Button
                size="small"
                disabled={busy || presetId === ''}
                onClick={() => { if (presetId !== '') onMakeDefault(presetId); }}
                sx={{ textTransform: 'none', fontSize: '0.72rem', color: '#94a3b8' }}
            >
                Make brand default
            </Button>
            <TextField
                size="small"
                placeholder="Preset name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={busy}
                sx={{ width: 160, '& .MuiInputBase-input': { fontSize: '0.75rem', color: '#e2e8f0' } }}
            />
            <FormControlLabel
                control={<Checkbox size="small" checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} />}
                label="Brand default"
                sx={{ '& .MuiFormControlLabel-label': { fontSize: '0.7rem', color: '#94a3b8' }, mr: 0 }}
            />
            <Button
                size="small"
                variant="outlined"
                disabled={busy || !name.trim()}
                onClick={() => {
                    onSave(name.trim(), isDefault);
                    setName('');
                    setIsDefault(false);
                }}
                sx={{ textTransform: 'none', fontSize: '0.72rem' }}
            >
                Save preset
            </Button>
        </Box>
    );
}
