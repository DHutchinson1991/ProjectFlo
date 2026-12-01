'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Grid, Stack, Typography, Box, Chip, TextField, Button, Tooltip } from '@mui/material';
import { Undo as UndoIcon } from '@mui/icons-material';
import type { Project } from '../../types/project.types';
import { PHASE_CONFIG_MAP } from '../../constants/project-phases';
import { useUpdateProject } from '../../hooks/useProjectMutations';
import { useMutation, useQuery } from '@tanstack/react-query';
import { inquiriesApi } from '@/features/workflow/inquiries/api';
import { projectsApi, type BookingBrief, type BookedPlace } from '../../api';

interface ProjectTabProps {
    project: Project;
    onRefresh: () => Promise<void>;
    onSnackbar?: (msg: string, severity?: 'success' | 'error') => void;
}

function dateInputValue(value: string | null | undefined): string {
    if (!value) return '';
    return value.slice(0, 10);
}

export function ProjectTab({ project, onRefresh, onSnackbar }: ProjectTabProps) {
    const router = useRouter();
    const updateProject = useUpdateProject();
    const [weddingDate, setWeddingDate] = useState(() => dateInputValue(project.wedding_date));
    const [guestCount, setGuestCount] = useState(project.guest_count ?? '');
    const [reverting, setReverting] = useState(false);

    useEffect(() => {
        setWeddingDate(dateInputValue(project.wedding_date));
        setGuestCount(project.guest_count ?? '');
    }, [project.wedding_date, project.guest_count]);

    async function saveWeddingDate(value: string) {
        if (!value || value === dateInputValue(project.wedding_date)) return;
        try {
            await updateProject.mutateAsync({ id: project.id, data: { wedding_date: value } });
            await onRefresh();
        } catch {
            setWeddingDate(dateInputValue(project.wedding_date));
        }
    }

    async function saveGuestCount(value: string) {
        const next = value.trim();
        if (next === (project.guest_count ?? '')) return;
        if (next !== '' && !/^\d+$/.test(next)) {
            setGuestCount(project.guest_count ?? '');
            return;
        }
        try {
            await updateProject.mutateAsync({ id: project.id, data: { guest_count: next || null } });
            await onRefresh();
        } catch {
            setGuestCount(project.guest_count ?? '');
        }
    }
    const column = useQuery({
        queryKey: ['workflow', 'inquiries', project.inquiry_id, 'column'],
        queryFn: () => inquiriesApi.getColumn(project.inquiry_id as number),
        enabled: Boolean(project.inquiry_id),
    });
    const brief = readBrief(project.package_contents_snapshot);
    const bringNewer = useMutation({
        mutationFn: () => projectsApi.saveBookingBrief(project.id, { action: brief ? 'refresh' : 'capture' }),
        onSuccess: () => onRefresh(),
    });
    const contact = project.contact ?? project.client?.contact;
    const tasks = [...(project.inquiry_tasks ?? []), ...(project.project_tasks ?? [])];
    const completedTasks = tasks.filter((t) => t.status === 'Completed');
    const totalTasks = tasks.length;
    const phaseConfig = PHASE_CONFIG_MAP.get(project.phase);

    return (
        <Grid container spacing={3} columns={12}>
            {/* Col 1 — Project Info */}
            <Grid item xs={12} md={4}>
                <Stack spacing={3}>
                    <InfoCard title="Project Details">
                        <InfoRow label="Project Name" value={project.project_name ?? '—'} />
                        <InfoRow label="Event Type" value={project.event_type?.name ?? (project.event_category ? project.event_category.charAt(0).toUpperCase() + project.event_category.slice(1) : '—')} />
                        <FieldRow label="Wedding Date">
                            <TextField
                                type="date"
                                size="small"
                                value={weddingDate}
                                onChange={(event) => setWeddingDate(event.target.value)}
                                onBlur={() => saveWeddingDate(weddingDate)}
                                disabled={updateProject.isPending}
                                inputProps={{ 'aria-label': 'Wedding date' }}
                                sx={fieldSx}
                            />
                        </FieldRow>
                        <FieldRow label="Confirmed headcount">
                            <TextField
                                size="small"
                                value={guestCount}
                                placeholder="Exact number"
                                onChange={(event) => setGuestCount(event.target.value)}
                                onBlur={() => saveGuestCount(guestCount)}
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.currentTarget.blur();
                                    }
                                }}
                                disabled={updateProject.isPending}
                                inputProps={{ 'aria-label': 'Confirmed headcount' }}
                                sx={fieldSx}
                            />
                        </FieldRow>
                        <InfoRow label="Package" value={project.source_package?.name ?? '—'} />
                        {project.booking_date && (
                            <InfoRow
                                label="Booking Date"
                                value={new Date(project.booking_date).toLocaleDateString()}
                            />
                        )}
                        {project.inquiry_id && (
                            <Tooltip title="DEV: Revert this project back to an inquiry">
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="warning"
                                    startIcon={<UndoIcon sx={{ fontSize: 14 }} />}
                                    disabled={reverting}
                                    onClick={async () => {
                                        if (reverting || !project.inquiry_id) return;
                                        if (!window.confirm('Revert this project to its inquiry? Schedule and booking state may be affected.')) {
                                            return;
                                        }
                                        setReverting(true);
                                        try {
                                            const { inquiryId } = await projectsApi.revertToInquiry(project.id);
                                            onSnackbar?.('Reverted to inquiry');
                                            router.push(`/inquiries/${inquiryId}`);
                                        } catch {
                                            onSnackbar?.('Failed to revert', 'error');
                                            setReverting(false);
                                        }
                                    }}
                                    sx={{
                                        mt: 1.5,
                                        fontSize: '0.7rem',
                                        textTransform: 'none',
                                        borderColor: 'rgba(245,158,11,0.4)',
                                        color: '#f59e0b',
                                    }}
                                >
                                    {reverting ? 'Reverting…' : 'Revert to Inquiry'}
                                </Button>
                            </Tooltip>
                        )}
                    </InfoCard>

                    {project.inquiry_id && (
                        <InfoCard title="From the inquiry">
                            <Typography
                                component={Link}
                                href={`/inquiries/${project.inquiry_id}`}
                                sx={{ color: '#93c5fd', fontSize: '0.8rem', display: 'inline-block', mb: 1, textDecoration: 'none' }}
                            >
                                Inquiry #{project.inquiry_id}
                            </Typography>
                            <Typography sx={{ color: '#e2e8f0', fontSize: '0.85rem', mb: 1 }}>
                                {brief?.snapshot || column.data?.snapshot || 'No snapshot yet.'}
                            </Typography>
                            {brief ? (
                                <>
                                    <PlaceLine place={brief.ceremony} fallback="Ceremony not recorded" />
                                    <PlaceLine
                                        place={brief.reception}
                                        fallback={brief.receptionState === 'same' ? 'Reception is the same place' : 'Reception not chosen'}
                                    />
                                    {brief.priorities.map((item) => (
                                        <Typography key={item.label} sx={{ color: '#cbd5e1', fontSize: '0.8rem', mt: 0.5 }}>
                                            {item.label}: {item.text}
                                        </Typography>
                                    ))}
                                </>
                            ) : column.data?.priorities.map((item) => (
                                <Typography key={item.label} sx={{ color: '#cbd5e1', fontSize: '0.8rem', mt: 0.5 }}>
                                    {item.label}: {item.text}
                                </Typography>
                            ))}
                            {column.data?.agreedLocations.map((place, index) => {
                                const address = place.address && place.name && place.address.toLowerCase().startsWith(place.name.toLowerCase())
                                    ? place.address.slice(place.name.length).replace(/^,\s*/, '')
                                    : place.address;
                                return (
                                    <InfoRow key={`${place.name}-${index}`} label="Schedule location" value={[place.name, address].filter(Boolean).join(', ') || '—'} />
                                );
                            })}
                            <Button
                                size="small"
                                disabled={bringNewer.isPending}
                                onClick={() => {
                                    if (window.confirm('Replace the project description with the inquiry’s current customer information? The schedule and package stay as they are.')) {
                                        bringNewer.mutate();
                                    }
                                }}
                                sx={{ mt: 1.5, color: '#93c5fd', textTransform: 'none' }}
                            >
                                Bring newer customer information
                            </Button>
                        </InfoCard>
                    )}

                    <InfoCard title="Contact">
                        <InfoRow label="Name" value={`${contact?.first_name ?? ''} ${contact?.last_name ?? ''}`.trim() || '—'} />
                        <InfoRow label="Email" value={contact?.email ?? '—'} />
                        {contact?.phone_number && <InfoRow label="Phone" value={contact.phone_number} />}
                    </InfoCard>
                </Stack>
            </Grid>

            {/* Col 2 — Phase & Status */}
            <Grid item xs={12} md={4}>
                <Stack spacing={3}>
                    <InfoCard title="Status">
                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1 }}>
                            <Chip
                                label={project.status.replace('_', ' ')}
                                size="small"
                                sx={{ fontWeight: 600 }}
                            />
                            {phaseConfig && (
                                <Chip
                                    label={phaseConfig.name}
                                    size="small"
                                    sx={{
                                        backgroundColor: phaseConfig.color + '20',
                                        color: phaseConfig.color,
                                        fontWeight: 600,
                                    }}
                                />
                            )}
                        </Box>
                        <InfoRow
                            label="Tasks Progress"
                            value={`${completedTasks.length} / ${totalTasks} completed`}
                        />
                    </InfoCard>

                    {project.notes && (
                        <InfoCard title="Notes">
                            <Typography sx={{ color: '#cbd5e1', fontSize: '0.85rem', whiteSpace: 'pre-wrap' }}>
                                {project.notes}
                            </Typography>
                        </InfoCard>
                    )}
                </Stack>
            </Grid>

            {/* Col 3 — Key Dates & Finance Summary */}
            <Grid item xs={12} md={4}>
                <Stack spacing={3}>
                    <InfoCard title="Key Dates">
                        {project.edit_start_date && (
                            <InfoRow label="Edit Start" value={new Date(project.edit_start_date).toLocaleDateString()} />
                        )}
                        {project.delivery_date && (
                            <InfoRow label="Delivery" value={new Date(project.delivery_date).toLocaleDateString()} />
                        )}
                        <InfoRow label="Created" value={new Date(project.created_at).toLocaleDateString()} />
                    </InfoCard>

                    <InfoCard title="Finance Summary">
                        <InfoRow label="Estimates" value={`${project.estimates?.length ?? 0}`} />
                        <InfoRow label="Quotes" value={`${project.quotes?.length ?? 0}`} />
                        <InfoRow label="Invoices" value={`${project.invoices?.length ?? 0}`} />
                        <InfoRow label="Contracts" value={`${project.contracts?.length ?? 0}`} />
                    </InfoCard>
                </Stack>
            </Grid>
        </Grid>
    );
}

/* ---- Shared sub-components ---- */

function readBrief(snapshot: Project['package_contents_snapshot']): BookingBrief | null {
    const raw = (snapshot as { booking_brief?: BookingBrief } | null)?.booking_brief;
    if (!raw || typeof raw.snapshot !== 'string') return null;
    return raw;
}

function PlaceLine({ place, fallback }: { place: BookedPlace | null; fallback: string }) {
    if (!place?.name) {
        return <Typography sx={{ color: '#94a3b8', fontSize: '0.8rem', mb: 0.75 }}>{fallback}</Typography>;
    }
    const certainty = [place.label, place.identityNote].filter(Boolean).join('. ');
    const address = place.address && place.name && place.address.toLowerCase().startsWith(place.name.toLowerCase())
        ? place.address.slice(place.name.length).replace(/^,\s*/, '')
        : place.address;
    return (
        <Box sx={{ mb: 0.75 }}>
            <Typography sx={{ color: '#64748b', fontSize: '0.75rem' }}>
                {place.role === 'ceremony' ? 'Ceremony' : 'Reception'}{certainty ? ` · ${certainty}` : ''}
            </Typography>
            <Typography sx={{ color: '#e2e8f0', fontSize: '0.85rem' }}>
                {[place.name, address].filter(Boolean).join(', ')}
            </Typography>
        </Box>
    );
}

function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <Box
            sx={{
                p: 2.5,
                borderRadius: 2,
                backgroundColor: 'rgba(30, 41, 59, 0.6)',
                border: '1px solid rgba(148, 163, 184, 0.08)',
            }}
        >
            <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', mb: 1.5 }}>
                {title}
            </Typography>
            {children}
        </Box>
    );
}

const fieldSx = {
    width: 168,
    '& .MuiInputBase-input': {
        color: '#e2e8f0',
        fontSize: '0.85rem',
        py: 0.75,
    },
    '& .MuiOutlinedInput-notchedOutline': {
        borderColor: 'rgba(148, 163, 184, 0.24)',
    },
    '& input': { colorScheme: 'dark' },
};

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, py: 0.75 }}>
            <Typography sx={{ color: '#64748b', fontSize: '0.85rem' }}>{label}</Typography>
            {children}
        </Box>
    );
}

function InfoRow({ label, value }: { label: string; value: string }) {
    return (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.75 }}>
            <Typography sx={{ color: '#64748b', fontSize: '0.85rem' }}>{label}</Typography>
            <Typography sx={{ color: '#e2e8f0', fontSize: '0.85rem', fontWeight: 500 }}>{value}</Typography>
        </Box>
    );
}
