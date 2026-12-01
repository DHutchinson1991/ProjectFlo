'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    Box,
    Typography,
    Chip,
    IconButton,
    Tooltip,
    Button,
} from '@mui/material';
import {
    Email as EmailIcon,
    Phone as PhoneIcon,
    ContentCopy as CopyIcon,
    Undo as UndoIcon,
} from '@mui/icons-material';
import type { Project } from '../../types/project.types';
import { ProjectStatus } from '../../types/project.types';
import { PROJECT_PHASE_TABS, PHASE_CONFIG_MAP } from '../../constants/project-phases';
import { projectsApi } from '../../api';
import { sectionColors } from '@/shared/theme/tokens';

interface ProjectHeaderProps {
    project: Project;
    onRefresh: () => Promise<void>;
    onSnackbar: (msg: string, severity?: 'success' | 'error') => void;
}

const STATUS_COLORS: Record<ProjectStatus, string> = {
    [ProjectStatus.ACTIVE]: '#10b981',
    [ProjectStatus.ON_HOLD]: '#f59e0b',
    [ProjectStatus.COMPLETED]: '#3b82f6',
    [ProjectStatus.CANCELLED]: '#ef4444',
};

export function ProjectHeader({ project, onSnackbar }: ProjectHeaderProps) {
    const router = useRouter();
    const [reverting, setReverting] = useState(false);
    const contact = project.contact ?? project.client?.contact;
    const firstName = contact?.first_name ?? '';
    const lastName = contact?.last_name ?? '';
    const email = contact?.email ?? '';
    const phone = contact?.phone_number;
    const projectTitle = project.project_name ?? `${firstName} & ${lastName}'s Wedding`;
    const phaseConfig = PHASE_CONFIG_MAP.get(project.phase);
    const statusColor = STATUS_COLORS[project.status];
    const phaseIdx = PROJECT_PHASE_TABS.findIndex((p) => p.id === project.phase);

    const weddingDate = project.wedding_date
        ? new Date(project.wedding_date).toLocaleDateString('en-US', {
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
        })
        : null;

    const daysToEvent = project.wedding_date
        ? Math.ceil((new Date(project.wedding_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        : null;

    const eventTypeLabel =
        project.event_type?.name ??
        (project.event_category
            ? project.event_category.charAt(0).toUpperCase() + project.event_category.slice(1)
            : null);

    const handleCopyPortalLink = () => {
        if (project.portal_token) {
            const portalUrl = `${window.location.origin}/portal/${project.portal_token}`;
            navigator.clipboard.writeText(portalUrl);
            onSnackbar('Portal link copied');
        }
    };

    const handleRevert = async () => {
        if (reverting || !project.inquiry_id) return;
        setReverting(true);
        try {
            const { inquiryId } = await projectsApi.revertToInquiry(project.id);
            onSnackbar('Reverted to inquiry');
            router.push(`/inquiries/${inquiryId}`);
        } catch {
            onSnackbar('Failed to revert', 'error');
            setReverting(false);
        }
    };

    const metaItems: Array<{ label: string; value: string; color?: string }> = [];
    if (weddingDate) metaItems.push({ label: 'Event', value: weddingDate });
    if (daysToEvent !== null) {
        metaItems.push({
            label: 'Countdown',
            value: daysToEvent > 0 ? `${daysToEvent}d` : daysToEvent === 0 ? 'Today' : 'Past',
            color: daysToEvent <= 7 ? '#ef4444' : daysToEvent <= 30 ? '#f59e0b' : '#10b981',
        });
    }
    if (phaseConfig) metaItems.push({ label: 'Phase', value: phaseConfig.name, color: phaseConfig.color });
    if (eventTypeLabel) metaItems.push({ label: 'Type', value: eventTypeLabel });
    if (project.source_package) metaItems.push({ label: 'Package', value: project.source_package.name });

    return (
        <Box
            sx={{
                // Cancel studio layout phone inset (`p: { xs: 1.5, md: 3 }`) so the header is a full-bleed band.
                mx: { xs: -1.5, md: 0 },
                mt: { xs: -1.5, md: 0 },
                width: { xs: 'calc(100% + 24px)', md: 'auto' },
                mb: { xs: 1.25, md: 2 },
                borderRadius: { xs: 0, md: 2 },
                bgcolor: 'rgba(15, 18, 28, 0.96)',
                borderTop: { xs: 'none', md: '1px solid rgba(148, 163, 184, 0.14)' },
                borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
                borderLeft: { xs: 'none', md: '1px solid rgba(148, 163, 184, 0.14)' },
                borderRight: { xs: 'none', md: '1px solid rgba(148, 163, 184, 0.14)' },
                overflow: 'hidden',
            }}
        >
            {/* Accent rail — projects section blue */}
            <Box
                sx={{
                    height: 2,
                    background: `linear-gradient(90deg, ${sectionColors.projects} 0%, rgba(59,130,246,0.15) 55%, transparent 100%)`,
                }}
            />

            {/* Identity + actions */}
            <Box
                sx={{
                    display: 'flex',
                    alignItems: { xs: 'flex-start', sm: 'center' },
                    justifyContent: 'space-between',
                    gap: 1,
                    px: { xs: 1.5, md: 2.5 },
                    pt: { xs: 1.1, md: 1.75 },
                    pb: { xs: 0.85, md: 1.25 },
                    flexWrap: 'nowrap',
                }}
            >
                <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1,
                            flexWrap: 'wrap',
                            minWidth: 0,
                        }}
                    >
                        <Typography
                            component="h1"
                            title={projectTitle}
                            sx={{
                                fontSize: { xs: '1.05rem', md: '1.35rem' },
                                fontWeight: 700,
                                color: '#f1f5f9',
                                lineHeight: 1.25,
                                letterSpacing: '-0.01em',
                                minWidth: 0,
                                maxWidth: { xs: '100%', md: 'none' },
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: { xs: 'nowrap', md: 'normal' },
                            }}
                        >
                            {projectTitle}
                        </Typography>
                        <Chip
                            label={project.status.replace('_', ' ')}
                            size="small"
                            sx={{
                                height: 22,
                                backgroundColor: `${statusColor}22`,
                                color: statusColor,
                                fontWeight: 700,
                                fontSize: '0.65rem',
                                textTransform: 'capitalize',
                                '& .MuiChip-label': { px: 1 },
                            }}
                        />
                    </Box>

                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 0.5,
                            mt: 0.35,
                            minWidth: 0,
                        }}
                    >
                        {(firstName || lastName) && (
                            <Typography
                                sx={{
                                    color: '#94a3b8',
                                    fontSize: { xs: '0.78rem', md: '0.85rem' },
                                    fontWeight: 500,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                }}
                            >
                                {firstName} {lastName}
                            </Typography>
                        )}
                        {email && (
                            <Tooltip title={email}>
                                <IconButton
                                    size="small"
                                    sx={{ color: '#64748b', p: 0.35 }}
                                    href={`mailto:${email}`}
                                    aria-label="Email contact"
                                >
                                    <EmailIcon sx={{ fontSize: 15 }} />
                                </IconButton>
                            </Tooltip>
                        )}
                        {phone && (
                            <Tooltip title={phone}>
                                <IconButton
                                    size="small"
                                    sx={{ color: '#64748b', p: 0.35 }}
                                    href={`tel:${phone}`}
                                    aria-label="Call contact"
                                >
                                    <PhoneIcon sx={{ fontSize: 15 }} />
                                </IconButton>
                            </Tooltip>
                        )}
                    </Box>
                </Box>

                <Box
                    sx={{
                        display: 'flex',
                        gap: 0.75,
                        alignItems: 'center',
                        flexShrink: 0,
                        ml: { xs: 0, sm: 'auto' },
                    }}
                >
                    {project.inquiry_id && (
                        <>
                            {/* Compact icon control on phone; labeled button from sm up */}
                            <Tooltip title="DEV: Revert to inquiry">
                                <IconButton
                                    size="small"
                                    onClick={handleRevert}
                                    disabled={reverting}
                                    aria-label="Revert to inquiry"
                                    sx={{
                                        display: { xs: 'inline-flex', sm: 'none' },
                                        color: '#f59e0b',
                                        border: '1px solid rgba(245,158,11,0.35)',
                                        borderRadius: 1.5,
                                        width: 32,
                                        height: 32,
                                    }}
                                >
                                    <UndoIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                            </Tooltip>
                            <Tooltip title="DEV: Revert to inquiry">
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="warning"
                                    startIcon={<UndoIcon sx={{ fontSize: 14 }} />}
                                    onClick={handleRevert}
                                    disabled={reverting}
                                    sx={{
                                        display: { xs: 'none', sm: 'inline-flex' },
                                        fontSize: '0.7rem',
                                        textTransform: 'none',
                                        py: 0.35,
                                        px: 1.25,
                                        minHeight: 30,
                                        borderColor: 'rgba(245,158,11,0.4)',
                                        color: '#f59e0b',
                                    }}
                                >
                                    {reverting ? 'Reverting…' : 'Revert to Inquiry'}
                                </Button>
                            </Tooltip>
                        </>
                    )}
                    {project.portal_token && (
                        <Tooltip title="Copy client portal link">
                            <IconButton
                                size="small"
                                onClick={handleCopyPortalLink}
                                aria-label="Copy client portal link"
                                sx={{
                                    color: '#64748b',
                                    border: '1px solid rgba(148,163,184,0.16)',
                                    borderRadius: 1.5,
                                    width: 32,
                                    height: 32,
                                }}
                            >
                                <CopyIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                        </Tooltip>
                    )}
                </Box>
            </Box>

            {/* Compact meta strip — single horizontal row (scrolls on narrow phones) */}
            {metaItems.length > 0 && (
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'stretch',
                        flexWrap: 'nowrap',
                        gap: 0,
                        px: { xs: 1.5, md: 2.5 },
                        pb: 1,
                        overflowX: 'auto',
                        WebkitOverflowScrolling: 'touch',
                        scrollbarWidth: 'none',
                        '&::-webkit-scrollbar': { display: 'none' },
                    }}
                >
                    {metaItems.map((item, index) => (
                        <Box
                            key={item.label}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                flex: '0 0 auto',
                                pr: index === metaItems.length - 1 ? 0 : { xs: 1.1, md: 2 },
                                mr: index === metaItems.length - 1 ? 0 : { xs: 1.1, md: 2 },
                                borderRight:
                                    index === metaItems.length - 1
                                        ? 'none'
                                        : '1px solid rgba(148, 163, 184, 0.12)',
                                minWidth: 0,
                            }}
                        >
                            <MetricField label={item.label} value={item.value} color={item.color} />
                        </Box>
                    ))}
                </Box>
            )}

            {/* Phase progress */}
            <Box
                sx={{
                    display: 'flex',
                    gap: 0.35,
                    px: { xs: 1.5, md: 2.5 },
                    pb: { xs: 1, md: 1.25 },
                }}
            >
                {PROJECT_PHASE_TABS.map((phase) => {
                    const currentIdx = PROJECT_PHASE_TABS.findIndex((p) => p.id === phase.id);
                    const isCompleted = currentIdx < phaseIdx;
                    const isCurrent = phase.id === project.phase;

                    return (
                        <Tooltip key={phase.tabId} title={phase.name} arrow>
                            <Box
                                sx={{
                                    flex: 1,
                                    height: 3,
                                    borderRadius: 1,
                                    backgroundColor: isCompleted
                                        ? phase.color
                                        : isCurrent
                                            ? `${phase.color}99`
                                            : 'rgba(148, 163, 184, 0.14)',
                                    transition: 'background-color 0.25s ease',
                                    boxShadow: isCurrent ? `0 0 0 1px ${phase.color}33` : 'none',
                                }}
                            />
                        </Tooltip>
                    );
                })}
            </Box>
        </Box>
    );
}

function MetricField({ label, value, color }: { label: string; value: string; color?: string }) {
    return (
        <Box sx={{ minWidth: 0, maxWidth: { xs: 160, md: 'none' } }}>
            <Typography
                sx={{
                    color: '#64748b',
                    fontSize: '0.58rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    lineHeight: 1.1,
                    mb: 0.2,
                }}
            >
                {label}
            </Typography>
            <Typography
                title={value}
                sx={{
                    color: color ?? '#e2e8f0',
                    fontSize: { xs: '0.78rem', md: '0.85rem' },
                    fontWeight: 600,
                    lineHeight: 1.2,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                }}
            >
                {value}
            </Typography>
        </Box>
    );
}
