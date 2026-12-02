'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { Box, Button, Chip, Link, TextField, Typography } from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { inquiriesApi, type InquiryColumnBrief, type InquiryColumnPlace } from '../../api';
import { getApiBaseUrl } from '@/shared/api/client/request';

const ColumnMap = dynamic(() => import('./ColumnMap'), { ssr: false });

export function InquiryColumn({
    inquiryId,
    overview,
    showSnapshot = true,
    showPriorities = true,
    venueEditing = true,
    onOpenVenues,
}: {
    inquiryId: number;
    overview?: React.ReactNode;
    showSnapshot?: boolean;
    showPriorities?: boolean;
    /** False on Overview: the map and photograph are a preview. Editing stays on Event Plan. */
    venueEditing?: boolean;
    onOpenVenues?: () => void;
}) {
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: ['workflow', 'inquiries', inquiryId, 'column'],
        queryFn: () => inquiriesApi.getColumn(inquiryId),
    });
    const brief = query.data;
    if (!brief) {
        return (
            <Box sx={{ px: 2.5, py: 2 }}>
                {overview}
                {query.isError && (
                    <Typography sx={{ color: '#94a3b8', fontSize: '0.8rem', mt: 1 }}>
                        Location details are unavailable. The inquiry itself is unchanged.
                    </Typography>
                )}
            </Box>
        );
    }
    const replace = (next: InquiryColumnBrief) => {
        queryClient.setQueryData(['workflow', 'inquiries', inquiryId, 'column'], next);
    };
    return (
        <Box sx={{ px: 2.5, py: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {showSnapshot && <Snapshot brief={brief} inquiryId={inquiryId} onChange={replace} />}
            {overview}
            <PlaceBlock title="Ceremony" place={brief.ceremony} inquiryId={inquiryId} onChange={replace} editing={venueEditing} onOpen={onOpenVenues} />
            {brief.receptionState !== 'unset' && (
                <PlaceBlock
                    title={brief.receptionSamePlace ? 'Reception — same place' : 'Reception'}
                    place={brief.reception}
                    inquiryId={inquiryId}
                    onChange={replace}
                    editing={venueEditing}
                    onOpen={onOpenVenues}
                />
            )}
            {showPriorities && <Priorities items={brief.priorities} />}
        </Box>
    );
}

function Snapshot({ brief, inquiryId, onChange }: { brief: InquiryColumnBrief; inquiryId: number; onChange: (next: InquiryColumnBrief) => void }) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(brief.snapshot ?? '');
    const [busy, setBusy] = useState(false);
    return (
        <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.75 }}>
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#94a3b8' }}>
                    Customer snapshot
                </Typography>
                <Chip size="small" label={brief.snapshotMode === 'manual' ? 'Edited' : 'Automatic'} sx={{ height: 20, fontSize: '0.65rem' }} />
            </Box>
            {editing ? (
                <TextField
                    multiline
                    minRows={3}
                    fullWidth
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                />
            ) : (
                <Typography sx={{ color: '#e2e8f0', fontSize: { xs: '0.82rem', md: '0.9rem' }, lineHeight: 1.45 }}>
                    {brief.snapshot || 'The snapshot is written when inquiry or discovery answers are saved.'}
                </Typography>
            )}
            {brief.snapshotStale && (
                <Typography sx={{ color: '#f59e0b', fontSize: '0.75rem', mt: 0.75 }}>
                    Newer answers are saved. Update from latest answers replaces this edit.
                </Typography>
            )}
            <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                {editing ? (
                    <Button size="small" variant="contained" disabled={busy} onClick={async () => {
                        setBusy(true);
                        try {
                            onChange(await inquiriesApi.saveSnapshot(inquiryId, draft));
                            setEditing(false);
                        } finally {
                            setBusy(false);
                        }
                    }}>Save edit</Button>
                ) : (
                    <Button size="small" onClick={() => { setDraft(brief.snapshot ?? ''); setEditing(true); }}>Edit</Button>
                )}
                <Button size="small" disabled={busy} onClick={async () => {
                    if (!window.confirm('Replace the edited snapshot with one built from the current answers?')) return;
                    setBusy(true);
                    try {
                        onChange(await inquiriesApi.restoreSnapshot(inquiryId));
                        setEditing(false);
                    } finally {
                        setBusy(false);
                    }
                }}>Update from latest answers</Button>
            </Box>
        </Box>
    );
}

function PlaceBlock({
    title,
    place,
    inquiryId,
    onChange,
    editing,
    onOpen,
}: {
    title: string;
    place: InquiryColumnPlace;
    inquiryId: number;
    onChange: (next: InquiryColumnBrief) => void;
    editing: boolean;
    onOpen?: () => void;
}) {
    const [busy, setBusy] = useState(false);
    const showMap = Boolean(place.bounds) || (place.showPin && place.lat != null && place.lng != null);
    return (
        <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, alignItems: 'center', mb: 0.75 }}>
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#94a3b8' }}>
                    {title}
                </Typography>
                <Chip size="small" label={place.label} sx={{ height: 20, fontSize: '0.65rem' }} />
            </Box>
            {place.customerText && (
                <Typography sx={{ color: '#cbd5e1', fontSize: '0.8rem', mb: 0.75 }}>
                    Customer said: {place.customerText}
                </Typography>
            )}
            {place.kind === 'choice' && !editing && (
                <Typography sx={{ color: '#f59e0b', fontSize: '0.8rem', mb: 0.75 }}>
                    More than one place matches. Choose it in Event Plan.
                </Typography>
            )}
            {place.kind === 'unknown' && !place.customerText && (
                <Typography sx={{ color: '#64748b', fontSize: '0.85rem' }}>No location yet.</Typography>
            )}
            {place.kind === 'choice' && editing && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                    <Typography sx={{ color: '#f59e0b', fontSize: '0.8rem' }}>More than one place matches. Choose one before treating it as verified.</Typography>
                    {place.candidates.map((candidate) => (
                        <Button
                            key={`${candidate.locationId ?? candidate.osmId}-${candidate.name}`}
                            size="small"
                            variant="outlined"
                            disabled={busy}
                            onClick={async () => {
                                setBusy(true);
                                try {
                                    onChange(await inquiriesApi.chooseLocation(inquiryId, {
                                        role: place.role,
                                        locationId: candidate.locationId,
                                        osmId: candidate.osmId,
                                    }));
                                } finally {
                                    setBusy(false);
                                }
                            }}
                        >
                            {candidate.name}{candidate.address ? ` — ${candidate.address}` : ''}
                        </Button>
                    ))}
                </Box>
            )}
            {showMap && (
                <Box
                    sx={{ borderRadius: 2, overflow: 'hidden', border: '1px solid rgba(59,130,246,0.25)', minHeight: 220, cursor: onOpen && !editing ? 'pointer' : 'default' }}
                    onClick={onOpen && !editing ? onOpen : undefined}
                    role={onOpen && !editing ? 'button' : undefined}
                    tabIndex={onOpen && !editing ? 0 : undefined}
                    onKeyDown={onOpen && !editing ? (event) => { if (event.key === 'Enter' || event.key === ' ') onOpen(); } : undefined}
                >
                    <ColumnMap lat={place.lat} lng={place.lng} bounds={place.bounds} showPin={place.showPin} />
                </Box>
            )}
            {place.photoUrl ? (
                <Box sx={{ mt: 1 }}>
                    <Box component="img" src={photoSrc(place.photoUrl)} alt={place.name || 'Venue'} sx={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 2 }} />
                    <Typography sx={{ color: '#94a3b8', fontSize: '0.7rem', mt: 0.5 }}>
                        {place.photoAuthor || 'Photograph'} · {place.photoLicense}
                        {place.photoSourceUrl && (
                            <> · <Link href={place.photoSourceUrl} target="_blank" rel="noreferrer">Source</Link></>
                        )}
                    </Typography>
                </Box>
            ) : place.kind === 'venue' && (
                <Box sx={{ mt: 1, height: 120, borderRadius: 2, border: '1px dashed rgba(148,163,184,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Typography sx={{ color: '#64748b', fontSize: '0.8rem' }}>No photograph yet</Typography>
                </Box>
            )}
            {place.name && <Typography sx={{ color: '#f8fafc', fontWeight: 700, mt: 1 }}>{place.name}</Typography>}
            {place.address && <Typography sx={{ color: '#cbd5e1', fontSize: '0.8rem' }}>{place.address}</Typography>}
            {place.description && (
                <Typography sx={{ color: '#e2e8f0', fontSize: '0.85rem', mt: 0.75 }}>
                    {place.description}
                    {place.attribution ? ` ${place.attribution}` : ''}
                </Typography>
            )}
            {place.website && (
                <Link href={place.website} target="_blank" rel="noreferrer" sx={{ fontSize: '0.8rem' }}>{place.website}</Link>
            )}
            {place.filmingNotes && (
                <Typography sx={{ color: '#cbd5e1', fontSize: '0.8rem', mt: 0.75 }}>Filming notes: {place.filmingNotes}</Typography>
            )}
            {place.identityNote && (
                <Typography sx={{ color: '#f59e0b', fontSize: '0.78rem', mt: 0.75 }}>{place.identityNote}</Typography>
            )}
            {editing && place.suggestions?.length > 0 && (
                <Typography sx={{ color: '#94a3b8', fontSize: '0.75rem', mt: 0.5 }}>
                    Refresh found different sourced text. The saved text was kept.
                </Typography>
            )}
            {!editing && onOpen && (
                <Button size="small" onClick={onOpen} sx={{ mt: 1, textTransform: 'none' }}>
                    Open in Event Plan
                </Button>
            )}
            {editing && <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                <Button size="small" disabled={busy} onClick={async () => {
                    setBusy(true);
                    try {
                        onChange(await inquiriesApi.refreshLocations(inquiryId));
                    } finally {
                        setBusy(false);
                    }
                }}>Refresh information</Button>
                {place.locationId && place.identity === 'needs_review' && (
                    <Button size="small" variant="outlined" disabled={busy} onClick={async () => {
                        setBusy(true);
                        try {
                            onChange(await inquiriesApi.confirmLocation(inquiryId, place.role));
                        } finally {
                            setBusy(false);
                        }
                    }}>Confirm this venue</Button>
                )}
                {place.locationId && place.identity === 'discrepancy' && (
                    <Button size="small" variant="outlined" disabled={busy} onClick={async () => {
                        setBusy(true);
                        try {
                            onChange(await inquiriesApi.confirmLocation(inquiryId, place.role));
                        } finally {
                            setBusy(false);
                        }
                    }}>Keep the studio pin</Button>
                )}
            </Box>}
        </Box>
    );
}

function Priorities({ items }: { items: Array<{ label: string; text: string }> }) {
    return (
        <Box>
            <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#94a3b8', mb: 0.75 }}>
                Planning priorities
            </Typography>
            {items.length === 0 ? (
                <Typography sx={{ color: '#64748b', fontSize: '0.85rem' }}>No customer priorities yet.</Typography>
            ) : items.map((item) => (
                <Typography key={item.label} sx={{ color: '#e2e8f0', fontSize: '0.85rem', mb: 0.5 }}>
                    <Box component="span" sx={{ color: '#94a3b8' }}>{item.label}: </Box>
                    {item.text}
                </Typography>
            ))}
        </Box>
    );
}

function photoSrc(url: string): string {
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${getApiBaseUrl()}${url}`;
}
