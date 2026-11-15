'use client';

import React from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';

type Loose = Record<string, unknown>;

function record(value: unknown): Loose | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Loose : null;
}

function list(value: unknown): Loose[] {
    return Array.isArray(value) ? value.filter((item): item is Loose => Boolean(record(item))) : [];
}

function text(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

function scenesOf(film: Loose): Loose[] {
    const instance = list(film.instance_scenes);
    if (instance.length > 0) return instance;
    return list(record(film.film)?.scenes);
}

function treatment(mode: string): string {
    if (mode === 'MONTAGE') return 'Montage';
    if (mode === 'MOMENTS') return 'Real time';
    return mode;
}

function musicLine(value: unknown): string {
    const music = record(value);
    if (!music) return '';
    const name = text(music.music_name);
    const artist = text(music.artist);
    if (name && artist) return `${name} · ${artist}`;
    return name || artist;
}

/**
 * Read-only film overview. Content Builder remains the editor.
 * It shows only fields the film record actually carries.
 */
export default function ContentOverview({
    films,
    hrefFor,
}: {
    films: unknown[];
    hrefFor: (film: { id: number }) => string;
}) {
    const rows = films.map(record).filter((film): film is Loose => Boolean(film));
    if (rows.length === 0) return null;
    return (
        <Stack spacing={1.25}>
            {rows.map((film) => {
                const id = Number(film.id);
                const name = text(film.title) || text(record(film.film)?.name) || text(film.name) || 'Untitled film';
                const scenes = scenesOf(film);
                return (
                    <Box key={id} sx={{ px: 2.25, py: 1.75, borderRadius: 3, border: '1px solid rgba(148,163,184,0.14)', bgcolor: 'rgba(15,18,28,0.72)' }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, alignItems: 'flex-start' }}>
                            <Box>
                                <Typography sx={{ color: '#f8fafc', fontWeight: 700 }}>{name}</Typography>
                                <Typography sx={{ color: '#94a3b8', fontSize: '0.75rem', mt: 0.25 }}>
                                    {scenes.length === 0 ? 'No scenes on this film yet.' : `${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'}`}
                                </Typography>
                            </Box>
                            {Number.isFinite(id) && (
                                <Button href={hrefFor({ id })} size="small" sx={{ textTransform: 'none', flexShrink: 0 }}>Open in Content Builder</Button>
                            )}
                        </Box>
                        {scenes.map((scene, index) => {
                            const moments = list(scene.moments);
                            const beats = list(scene.beats);
                            const source = text(record(scene.source_activity)?.name);
                            const mode = text(scene.mode);
                            const sceneMusic = musicLine(scene.scene_music);
                            return (
                                <Box key={Number(scene.id) || index} sx={{ mt: 1.25, pl: 1.25, borderLeft: '2px solid rgba(148,163,184,0.18)' }}>
                                    <Typography sx={{ color: '#e2e8f0', fontSize: '0.82rem', fontWeight: 700 }}>
                                        {index + 1}. {text(scene.name) || 'Untitled scene'}
                                        {mode ? ` · ${treatment(mode)}` : ''}
                                    </Typography>
                                    <Typography sx={{ color: '#94a3b8', fontSize: '0.75rem' }}>
                                        {source ? `Source activity: ${source}` : 'Scene is not tied to one activity'}
                                        {sceneMusic ? ` · ${sceneMusic}` : ''}
                                    </Typography>
                                    {moments.map((moment) => {
                                        const linked = text(record(moment.project_activity_moment)?.name) || text(record(moment.source_moment)?.name);
                                        const state = text(moment.link_state);
                                        const momentMusic = musicLine(moment.moment_music);
                                        const relationship = state === 'NEEDS_REVIEW' ? 'Needs review' : state === 'LINKED' ? 'Linked' : state === 'UNLINKED' ? 'Unlinked' : '';
                                        return (
                                            <Typography key={Number(moment.id)} sx={{ color: '#cbd5e1', fontSize: '0.75rem', mt: 0.25 }}>
                                                {text(moment.name) || 'Moment'}
                                                {linked ? ` · ${linked}` : ' · no scheduled moment'}
                                                {relationship ? ` · ${relationship}` : ''}
                                                {momentMusic ? ` · ${momentMusic}` : ''}
                                            </Typography>
                                        );
                                    })}
                                    {beats.map((beat) => {
                                        const notes = text(beat.notes);
                                        const state = text(beat.link_state);
                                        if (!notes && state !== 'NEEDS_REVIEW') return null;
                                        return (
                                            <Typography key={Number(beat.id)} sx={{ color: '#94a3b8', fontSize: '0.75rem', mt: 0.25 }}>
                                                {text(beat.name) || 'Beat'}
                                                {state === 'NEEDS_REVIEW' ? ' · Needs review' : ''}
                                                {notes ? ` · ${notes}` : ''}
                                            </Typography>
                                        );
                                    })}
                                </Box>
                            );
                        })}
                    </Box>
                );
            })}
        </Stack>
    );
}
