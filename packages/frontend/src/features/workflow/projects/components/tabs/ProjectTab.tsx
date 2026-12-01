'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    Box,
    Button,
    Chip,
    LinearProgress,
    Stack,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    Email as EmailIcon,
    Phone as PhoneIcon,
    Undo as UndoIcon,
} from '@mui/icons-material';
import type { Project } from '../../types/project.types';
import { PHASE_CONFIG_MAP } from '../../constants/project-phases';
import { useUpdateProject } from '../../hooks/useProjectMutations';
import { projectsApi } from '../../api';
import { ConversationNotesPanel } from '../shared/ConversationNotesPanel';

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
    const [eventDate, setEventDate] = useState(() => dateInputValue(project.wedding_date));
    const [guestCount, setGuestCount] = useState(project.guest_count ?? '');
    const [reverting, setReverting] = useState(false);

    useEffect(() => {
        setEventDate(dateInputValue(project.wedding_date));
        setGuestCount(project.guest_count ?? '');
    }, [project.wedding_date, project.guest_count]);

    async function saveEventDate(value: string) {
        if (!value || value === dateInputValue(project.wedding_date)) return;
        try {
            await updateProject.mutateAsync({ id: project.id, data: { wedding_date: value } });
            await onRefresh();
        } catch {
            setEventDate(dateInputValue(project.wedding_date));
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

    const contact = project.contact ?? project.client?.contact;
    const contactName = `${contact?.first_name ?? ''} ${contact?.last_name ?? ''}`.trim();
    const tasks = [...(project.inquiry_tasks ?? []), ...(project.project_tasks ?? [])];
    const completedTasks = tasks.filter((t) => t.status === 'Completed');
    const totalTasks = tasks.length;
    const taskPct = totalTasks > 0 ? Math.round((completedTasks.length / totalTasks) * 100) : 0;
    const phaseConfig = PHASE_CONFIG_MAP.get(project.phase);

    const financeItems = [
        { label: 'Estimates', value: project.estimates?.length ?? 0 },
        { label: 'Quotes', value: project.quotes?.length ?? 0 },
        { label: 'Invoices', value: project.invoices?.length ?? 0 },
        { label: 'Contracts', value: project.contracts?.length ?? 0 },
    ];

    const cardGap = { xs: 2, md: 2.5 } as const;

    return (
        <Box
            sx={{
                display: 'grid',
                gap: cardGap,
                // Phone: one column. Desktop: main + narrow rail — not three equal walls.
                gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.65fr) minmax(260px, 0.9fr)' },
                gridTemplateAreas: {
                    xs: `
                        "essentials"
                        "people"
                        "progress"
                        "notes"
                        "dates"
                        "finance"
                    `,
                    md: `
                        "essentials progress"
                        "people dates"
                        "notes finance"
                    `,
                },
                alignItems: 'start',
            }}
        >
            <Box sx={{ gridArea: 'essentials', minWidth: 0 }}>
                <InfoCard title="Essentials">
                    <Stack spacing={0.25}>
                        <FieldRow label="Event date">
                            <TextField
                                type="date"
                                size="small"
                                value={eventDate}
                                onChange={(event) => setEventDate(event.target.value)}
                                onBlur={() => saveEventDate(eventDate)}
                                disabled={updateProject.isPending}
                                inputProps={{ 'aria-label': 'Event date' }}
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
                        {project.booking_date && (
                            <InfoRow
                                label="Booked"
                                value={new Date(project.booking_date).toLocaleDateString()}
                            />
                        )}
                    </Stack>

                    {project.inquiry_id && (
                        <Box
                            sx={{
                                mt: 1.75,
                                pt: 1.5,
                                borderTop: '1px solid rgba(148, 163, 184, 0.1)',
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                gap: 1.25,
                            }}
                        >
                            <Typography
                                component={Link}
                                href={`/inquiries/${project.inquiry_id}`}
                                sx={{
                                    color: '#93c5fd',
                                    fontSize: '0.78rem',
                                    textDecoration: 'none',
                                    '&:hover': { textDecoration: 'underline' },
                                }}
                            >
                                Open inquiry #{project.inquiry_id}
                            </Typography>
                            <Tooltip title="DEV: Revert this project back to an inquiry">
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="warning"
                                    startIcon={<UndoIcon sx={{ fontSize: 14 }} />}
                                    disabled={reverting}
                                    onClick={async () => {
                                        if (reverting || !project.inquiry_id) return;
                                        if (
                                            !window.confirm(
                                                'Revert this project to its inquiry? Schedule and booking state may be affected.',
                                            )
                                        ) {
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
                                        fontSize: '0.7rem',
                                        textTransform: 'none',
                                        borderColor: 'rgba(245,158,11,0.4)',
                                        color: '#f59e0b',
                                        ml: { xs: 0, sm: 'auto' },
                                    }}
                                >
                                    {reverting ? 'Reverting…' : 'Revert to Inquiry'}
                                </Button>
                            </Tooltip>
                        </Box>
                    )}
                </InfoCard>
            </Box>

            <Box sx={{ gridArea: 'people', minWidth: 0 }}>
                <InfoCard title="People">
                    {contactName || contact?.email ? (
                        <Box
                            sx={{
                                display: 'flex',
                                flexDirection: { xs: 'column', sm: 'row' },
                                alignItems: { xs: 'stretch', sm: 'center' },
                                justifyContent: 'space-between',
                                gap: 1.25,
                            }}
                        >
                            <Box sx={{ minWidth: 0 }}>
                                <Typography
                                    sx={{
                                        color: '#f1f5f9',
                                        fontSize: '0.95rem',
                                        fontWeight: 600,
                                        lineHeight: 1.3,
                                    }}
                                >
                                    {contactName || 'Primary contact'}
                                </Typography>
                                <Typography
                                    sx={{
                                        color: '#64748b',
                                        fontSize: '0.72rem',
                                        fontWeight: 600,
                                        letterSpacing: '0.04em',
                                        textTransform: 'uppercase',
                                        mt: 0.35,
                                    }}
                                >
                                    Primary contact
                                </Typography>
                                {contact?.email && (
                                    <Typography
                                        sx={{
                                            color: '#94a3b8',
                                            fontSize: '0.8rem',
                                            mt: 0.75,
                                            wordBreak: 'break-all',
                                        }}
                                    >
                                        {contact.email}
                                    </Typography>
                                )}
                            </Box>
                            <Stack direction="row" spacing={0.75} sx={{ flexShrink: 0 }}>
                                {contact?.email && (
                                    <Tooltip title={contact.email}>
                                        <Button
                                            size="small"
                                            href={`mailto:${contact.email}`}
                                            startIcon={<EmailIcon sx={{ fontSize: 15 }} />}
                                            sx={personActionSx}
                                        >
                                            Email
                                        </Button>
                                    </Tooltip>
                                )}
                                {contact?.phone_number && (
                                    <Tooltip title={contact.phone_number}>
                                        <Button
                                            size="small"
                                            href={`tel:${contact.phone_number}`}
                                            startIcon={<PhoneIcon sx={{ fontSize: 15 }} />}
                                            sx={personActionSx}
                                        >
                                            Call
                                        </Button>
                                    </Tooltip>
                                )}
                            </Stack>
                        </Box>
                    ) : (
                        <Typography sx={{ color: '#94a3b8', fontSize: '0.85rem' }}>
                            No primary contact on this project yet.
                        </Typography>
                    )}
                    <Typography sx={{ color: '#64748b', fontSize: '0.75rem', mt: 1.5, lineHeight: 1.45 }}>
                        Household and secondary contacts live under Customers.
                    </Typography>
                </InfoCard>
            </Box>

            <Box sx={{ gridArea: 'progress', minWidth: 0 }}>
                <InfoCard title="Progress">
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
                        <Chip
                            label={project.status.replace('_', ' ')}
                            size="small"
                            sx={{ fontWeight: 600, textTransform: 'capitalize' }}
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
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.75 }}>
                        <Typography sx={{ color: '#64748b', fontSize: '0.8rem' }}>Tasks</Typography>
                        <Typography sx={{ color: '#e2e8f0', fontSize: '0.8rem', fontWeight: 600 }}>
                            {completedTasks.length} / {totalTasks}
                        </Typography>
                    </Box>
                    <LinearProgress
                        variant="determinate"
                        value={taskPct}
                        sx={{
                            height: 6,
                            borderRadius: 999,
                            backgroundColor: 'rgba(148, 163, 184, 0.12)',
                            '& .MuiLinearProgress-bar': {
                                borderRadius: 999,
                                backgroundColor: '#3b82f6',
                            },
                        }}
                    />
                </InfoCard>
            </Box>

            <Box sx={{ gridArea: 'notes', minWidth: 0 }}>
                {project.notes ? (
                    <InfoCard title="Conversation notes">
                        <ConversationNotesPanel notes={project.notes} title="" dense />
                    </InfoCard>
                ) : (
                    <InfoCard title="Conversation notes">
                        <Typography sx={{ color: '#64748b', fontSize: '0.85rem' }}>
                            No conversation notes yet.
                        </Typography>
                    </InfoCard>
                )}
            </Box>

            <Box sx={{ gridArea: 'dates', minWidth: 0 }}>
                <InfoCard title="Key dates">
                    {project.edit_start_date && (
                        <InfoRow
                            label="Edit start"
                            value={new Date(project.edit_start_date).toLocaleDateString()}
                        />
                    )}
                    {project.delivery_date && (
                        <InfoRow
                            label="Delivery"
                            value={new Date(project.delivery_date).toLocaleDateString()}
                        />
                    )}
                    <InfoRow label="Created" value={new Date(project.created_at).toLocaleDateString()} />
                </InfoCard>
            </Box>

            <Box sx={{ gridArea: 'finance', minWidth: 0 }}>
                <InfoCard title="Finance">
                    <Box
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 1fr',
                            gap: 1,
                        }}
                    >
                        {financeItems.map((item) => (
                            <Box
                                key={item.label}
                                sx={{
                                    px: 1.25,
                                    py: 1,
                                    borderRadius: 1.5,
                                    backgroundColor: 'rgba(15, 23, 42, 0.45)',
                                    border: '1px solid rgba(148, 163, 184, 0.08)',
                                }}
                            >
                                <Typography
                                    sx={{
                                        color: '#64748b',
                                        fontSize: '0.68rem',
                                        fontWeight: 600,
                                        letterSpacing: '0.04em',
                                        textTransform: 'uppercase',
                                    }}
                                >
                                    {item.label}
                                </Typography>
                                <Typography
                                    sx={{
                                        color: '#e2e8f0',
                                        fontSize: '1.05rem',
                                        fontWeight: 700,
                                        mt: 0.35,
                                        lineHeight: 1.1,
                                    }}
                                >
                                    {item.value}
                                </Typography>
                            </Box>
                        ))}
                    </Box>
                    <Typography sx={{ color: '#64748b', fontSize: '0.72rem', mt: 1.25 }}>
                        Counts only — open Proposal / finance flows for detail.
                    </Typography>
                </InfoCard>
            </Box>
        </Box>
    );
}

/* ---- Shared sub-components ---- */

function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <Box
            sx={{
                p: { xs: 2, md: 2.5 },
                borderRadius: 2,
                backgroundColor: 'rgba(30, 41, 59, 0.6)',
                border: '1px solid rgba(148, 163, 184, 0.08)',
            }}
        >
            <Typography
                sx={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: '#94a3b8',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    mb: 1.5,
                }}
            >
                {title}
            </Typography>
            {children}
        </Box>
    );
}

const fieldSx = {
    width: { xs: '100%', sm: 168 },
    maxWidth: 220,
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

const personActionSx = {
    color: '#93c5fd',
    textTransform: 'none' as const,
    fontSize: '0.78rem',
    border: '1px solid rgba(147, 197, 253, 0.22)',
    px: 1.25,
    minWidth: 0,
    '&:hover': {
        borderColor: 'rgba(147, 197, 253, 0.45)',
        backgroundColor: 'rgba(59, 130, 246, 0.08)',
    },
};

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <Box
            sx={{
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                justifyContent: 'space-between',
                alignItems: { xs: 'stretch', sm: 'center' },
                gap: { xs: 0.5, sm: 1 },
                py: 0.85,
            }}
        >
            <Typography sx={{ color: '#64748b', fontSize: '0.85rem' }}>{label}</Typography>
            {children}
        </Box>
    );
}

function InfoRow({ label, value }: { label: string; value: string }) {
    return (
        <Box
            sx={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 1,
                py: 0.75,
            }}
        >
            <Typography sx={{ color: '#64748b', fontSize: '0.85rem' }}>{label}</Typography>
            <Typography sx={{ color: '#e2e8f0', fontSize: '0.85rem', fontWeight: 500, textAlign: 'right' }}>
                {value}
            </Typography>
        </Box>
    );
}
