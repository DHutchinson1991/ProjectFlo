'use client';

import React from 'react';
import Link from 'next/link';
import {
    Box,
    Typography,
    Chip,
    IconButton,
    Tooltip,
} from '@mui/material';
import {
    Email as EmailIcon,
    Phone as PhoneIcon,
    ContentCopy as CopyIcon,
    Inventory2Outlined as PackageIcon,
} from '@mui/icons-material';
import type { Project } from '../../types/project.types';
import { ProjectStatus } from '../../types/project.types';
import { PROJECT_PHASE_TABS, PHASE_CONFIG_MAP } from '../../constants/project-phases';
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

    const packageId = project.source_package?.id ?? project.source_package_id ?? null;
    const packageName = project.source_package?.name ?? null;

    const metaItems: Array<{ label: string; value: string; color?: string }> = [];
    if (weddingDate) metaItems.push({ label: 'Event', value: weddingDate });
    if (phaseConfig) metaItems.push({ label: 'Phase', value: phaseConfig.name, color: phaseConfig.color });
    if (eventTypeLabel) metaItems.push({ label: 'Type', value: eventTypeLabel });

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

                {project.portal_token && (
                    <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center', flexShrink: 0, ml: 'auto' }}>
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
                    </Box>
                )}
            </Box>

            {/* Compact meta strip — Event / Phase / Type share space; package is an icon only */}
            {(metaItems.length > 0 || packageId) && (
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'nowrap',
                        gap: 0,
                        px: { xs: 1.5, md: 2.5 },
                        pb: 1,
                        minWidth: 0,
                    }}
                >
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'stretch',
                            flex: '1 1 auto',
                            minWidth: 0,
                            gap: 0,
                        }}
                    >
                        {metaItems.map((item, index) => (
                            <Box
                                key={item.label}
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    flex: '1 1 0',
                                    minWidth: 0,
                                    pr: index === metaItems.length - 1 ? 0 : { xs: 1.1, md: 2 },
                                    mr: index === metaItems.length - 1 ? 0 : { xs: 1.1, md: 2 },
                                    borderRight:
                                        index === metaItems.length - 1
                                            ? 'none'
                                            : '1px solid rgba(148, 163, 184, 0.12)',
                                }}
                            >
                                <MetricField
                                    label={item.label}
                                    value={item.value}
                                    color={item.color}
                                />
                            </Box>
                        ))}
                    </Box>

                    {packageId != null && (
                        <Tooltip title={packageName ? `Open package: ${packageName}` : 'Open package'}>
                            <IconButton
                                component={Link}
                                href={`/packages/${packageId}`}
                                size="small"
                                aria-label={packageName ? `Open package ${packageName}` : 'Open package'}
                                sx={{
                                    ml: { xs: 1, md: 1.5 },
                                    flexShrink: 0,
                                    color: '#93c5fd',
                                    border: '1px solid rgba(147, 197, 253, 0.22)',
                                    borderRadius: 1.5,
                                    width: 34,
                                    height: 34,
                                    '&:hover': {
                                        borderColor: 'rgba(147, 197, 253, 0.45)',
                                        backgroundColor: 'rgba(59, 130, 246, 0.08)',
                                    },
                                }}
                            >
                                <PackageIcon sx={{ fontSize: 18 }} />
                            </IconButton>
                        </Tooltip>
                    )}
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

function MetricField({
    label,
    value,
    color,
}: {
    label: string;
    value: string;
    color?: string;
}) {
    return (
        <Box sx={{ minWidth: 0, width: '100%' }}>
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
