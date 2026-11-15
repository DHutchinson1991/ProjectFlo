'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Box, Checkbox, CircularProgress, TextField, Typography } from '@mui/material';
import { instanceFilmsApi } from '@/features/content/films/api/instance-films.api';

type Shot = {
    key: string;
    id: number;
    kind: 'moment' | 'beat';
    name: string;
    savedName: string;
    captured: boolean;
};

type SceneShots = {
    id: number;
    name: string;
    shots: Shot[];
};

export function WeddingShotList({ projectFilmId }: { projectFilmId: number }) {
    const [scenes, setScenes] = useState<SceneShots[]>([]);
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const rows = await instanceFilmsApi.scenes.getAll(projectFilmId) as Array<{
                id: number;
                name: string;
                order_index?: number;
                moments?: Array<{ id: number; name: string; order_index?: number }>;
                beats?: Array<{ id: number; name: string; captured?: boolean; order_index?: number }>;
            }>;
            setScenes(
                (rows || [])
                    .map((scene) => {
                        const moments = (scene.moments || [])
                            .slice()
                            .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
                            .map((moment) => ({
                                key: `moment-${moment.id}`,
                                id: moment.id,
                                kind: 'moment' as const,
                                name: moment.name,
                                savedName: moment.name,
                                captured: false,
                            }));
                        const beats = (scene.beats || [])
                            .slice()
                            .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
                            .map((beat) => ({
                                key: `beat-${beat.id}`,
                                id: beat.id,
                                kind: 'beat' as const,
                                name: beat.name,
                                savedName: beat.name,
                                captured: beat.captured === true,
                            }));
                        return { id: scene.id, name: scene.name, shots: [...moments, ...beats] };
                    })
                    .filter((scene) => scene.shots.length > 0),
            );
        } catch {
            setScenes([]);
        } finally {
            setLoading(false);
        }
    }, [projectFilmId]);

    useEffect(() => {
        void load();
    }, [load]);

    const patchShot = async (shot: Shot, next: Partial<Pick<Shot, 'name' | 'captured'>>) => {
        const updated = {
            ...shot,
            ...next,
            savedName: next.name ?? shot.savedName,
        };
        setScenes((current) => current.map((scene) => ({
            ...scene,
            shots: scene.shots.map((row) => (row.key === shot.key ? updated : row)),
        })));
        try {
            if (shot.kind === 'moment') {
                await instanceFilmsApi.moments.update(shot.id, { name: updated.name });
            } else {
                await instanceFilmsApi.beats.update(shot.id, {
                    name: updated.name,
                    captured: updated.captured,
                });
            }
        } catch {
            void load();
        }
    };

    if (loading) {
        return <Box sx={{ display: 'flex', justifyContent: 'center', py: 1 }}><CircularProgress size={16} /></Box>;
    }

    if (scenes.length === 0) {
        return <Typography sx={{ fontSize: '0.68rem', color: '#64748b', px: 0.5 }}>No shots on this film yet.</Typography>;
    }

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {scenes.map((scene) => (
                <Box key={scene.id}>
                    <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#94a3b8', mb: 0.25 }}>
                        {scene.name}
                    </Typography>
                    {scene.shots.map((shot) => (
                        <Box key={shot.key} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            {shot.kind === 'beat' ? (
                                <Checkbox
                                    size="small"
                                    checked={shot.captured}
                                    onChange={(event) => { void patchShot(shot, { captured: event.target.checked }); }}
                                    inputProps={{ 'aria-label': `Captured ${shot.name}` }}
                                    sx={{ p: 0.25, color: '#64748b', '&.Mui-checked': { color: '#648CFF' } }}
                                />
                            ) : (
                                <Box sx={{ width: 18, flexShrink: 0 }} />
                            )}
                            <TextField
                                variant="standard"
                                value={shot.name}
                                onChange={(event) => {
                                    const name = event.target.value;
                                    setScenes((current) => current.map((row) => ({
                                        ...row,
                                        shots: row.shots.map((item) => (item.key === shot.key ? { ...item, name } : item)),
                                    })));
                                }}
                                onBlur={(event) => {
                                    const name = event.target.value.trim();
                                    if (name && name !== shot.savedName) void patchShot(shot, { name });
                                }}
                                sx={{
                                    flex: 1,
                                    '& .MuiInputBase-input': {
                                        fontSize: '0.75rem',
                                        color: shot.captured ? '#94a3b8' : '#e2e8f0',
                                        textDecoration: shot.captured ? 'line-through' : 'none',
                                        py: 0.25,
                                    },
                                }}
                            />
                        </Box>
                    ))}
                </Box>
            ))}
        </Box>
    );
}
