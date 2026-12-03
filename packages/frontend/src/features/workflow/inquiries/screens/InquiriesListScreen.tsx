"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
    Box,
    Typography,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Alert,
    Snackbar,
    Chip,
    IconButton,
    Tooltip,
    TextField,
    InputAdornment,
    MenuItem,
    Select,
    FormControl,
} from '@mui/material';
import { StudioTable, type StudioColumn } from '@/shared/ui/StudioTable';
import { StudioListSkeleton } from '@/shared/ui/StudioListSkeleton';
import { sectionColors } from '@/shared/theme/tokens';
import {
    Add as AddIcon,
    Email as EmailIcon,
    Delete as DeleteIcon,
    Place as PlaceIcon,
    Search as SearchIcon,
    Close as CloseIcon,
    AttachMoney,
    AccessTime,
    Person as PersonIcon,
    Timeline as PipelineIcon,
    Event as EventIcon,
    Inventory2 as PackageIcon,
} from '@mui/icons-material';
import { useRouter } from 'next/navigation';
import { inquiriesApi } from '@/features/workflow/inquiries/api';
import { Inquiry, CreateInquiryData, InquiryStatus } from '@/features/workflow/inquiries/types';
import { humanize } from '@/features/workflow/inquiries/lib/helpers';
import { useBrand } from '@/features/platform/brand';
import { inquiryDetailKey, fetchInquiryDetail, INQUIRY_DETAIL_STALE_MS } from '@/features/workflow/inquiries/hooks/inquiry-detail-query';
import { inquiryListKey, useInquiriesList } from '@/features/workflow/inquiries/hooks/use-inquiries-list';
import { DEFAULT_CURRENCY } from '@projectflo/shared';
import { formatCurrency } from '@/shared/utils/formatUtils';

/* ------------------------------------------------------------------ */
/*  Pipeline stage definitions                                         */
/* ------------------------------------------------------------------ */

// Fallback stages used when inquiries have no task-based pipeline_stages
const LEGACY_PIPELINE_STAGES = [
    { key: 'New Lead',           color: '#22d3ee', bg: 'rgba(6,182,212,0.15)',   border: 'rgba(6,182,212,0.4)' },
    { key: 'Estimate Created',   color: '#94a3b8', bg: 'rgba(100,116,139,0.15)', border: 'rgba(100,116,139,0.4)' },
    { key: 'Estimate Sent',      color: '#60a5fa', bg: 'rgba(59,130,246,0.15)',  border: 'rgba(59,130,246,0.4)' },
    { key: 'Estimate Accepted',  color: '#34d399', bg: 'rgba(16,185,129,0.15)',  border: 'rgba(16,185,129,0.4)' },
    { key: 'Proposal Sent',      color: '#a78bfa', bg: 'rgba(139,92,246,0.15)',  border: 'rgba(139,92,246,0.4)' },
    { key: 'Contract Stage',     color: '#f59e0b', bg: 'rgba(245,158,11,0.15)',  border: 'rgba(245,158,11,0.4)' },
] as const;

/** Convert a hex color to an RGBA bg/border pair for chips. */
function hexToStageConfig(key: string, hex?: string | null) {
    const color = hex || '#94a3b8';
    return {
        key,
        color,
        bg: `${color}26`,    // ~15% opacity
        border: `${color}66`, // ~40% opacity
    };
}

/**
 * Build stage chips from the workflow template first, then append any
 * pipeline_stage values present in the list that the template omitted.
 * Without the orphans, chip counts can sum to less than All (N) — easy to
 * misread on a crowded mobile filter row as “fewer inquiries”.
 */
function buildPipelineStages(inquiries: Inquiry[]) {
    const withStages = inquiries.find(i => i.pipeline_stages && i.pipeline_stages.length > 0);
    const fromTemplate = withStages?.pipeline_stages
        ? withStages.pipeline_stages
            .slice()
            .sort((a, b) => a.order_index - b.order_index)
            .map(s => hexToStageConfig(s.name))
        : [...LEGACY_PIPELINE_STAGES];

    const seen = new Set(fromTemplate.map(s => s.key));
    const orphans: ReturnType<typeof hexToStageConfig>[] = [];
    for (const inq of inquiries) {
        const stage = inq.pipeline_stage || 'New Lead';
        if (seen.has(stage)) continue;
        seen.add(stage);
        orphans.push(hexToStageConfig(stage));
    }
    orphans.sort((a, b) => a.key.localeCompare(b.key));
    return [...fromTemplate, ...orphans];
}

type PipelineStageKey = string;

const getStageConfig = (stage: string | null | undefined, stages: ReturnType<typeof hexToStageConfig>[]) => {
    const found = stages.find(s => s.key === stage);
    return found ?? stages[0] ?? LEGACY_PIPELINE_STAGES[0];
};

type SortOption = 'newest' | 'oldest' | 'event_date' | 'value_high' | 'value_low';

/* ================================================================== */
/*  InquiriesListScreen                                                */
/* ================================================================== */

export default function InquiriesListScreen() {
    const { currentBrand } = useBrand();
    const router = useRouter();
    const queryClient = useQueryClient();
    const inquiriesQuery = useInquiriesList();
    const inquiries = inquiriesQuery.data ?? [];
    const isLoading = inquiriesQuery.isLoading && inquiriesQuery.data === undefined;

    /* ---- filter state ---- */
    const [searchQuery, setSearchQuery] = useState('');
    const [stageFilter, setStageFilter] = useState<PipelineStageKey | 'all'>('all');
    const [sortBy, setSortBy] = useState<SortOption>('newest');

    /* ---- notification state ---- */
    const [notification, setNotification] = useState<{ message: string; severity: 'success' | 'error' } | null>(null);

    /* ---- create state ---- */
    const [isCreating, setIsCreating] = useState(false);

    /* ---- delete dialog state ---- */
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [inquiryToDelete, setInquiryToDelete] = useState<Inquiry | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const showNotification = (message: string, severity: 'success' | 'error') => {
        setNotification({ message, severity });
    };

    /* ---- handlers ---- */

    const warmInquiry = (inquiryId: number) => {
        router.prefetch(`/inquiries/${inquiryId}`);
        void queryClient.prefetchQuery({
            queryKey: inquiryDetailKey(inquiryId),
            queryFn: () => fetchInquiryDetail(inquiryId),
            staleTime: INQUIRY_DETAIL_STALE_MS,
        });
    };

    const handleInquiryClick = (inquiryId: number) => {
        warmInquiry(inquiryId);
        router.push(`/inquiries/${inquiryId}`);
    };

    const handleDeleteClick = (e: React.MouseEvent, inquiry: Inquiry) => {
        e.stopPropagation();
        setInquiryToDelete(inquiry);
        setDeleteDialogOpen(true);
    };

    const handleDeleteConfirm = async () => {
        if (!inquiryToDelete) return;
        setIsDeleting(true);
        try {
            await inquiriesApi.delete(inquiryToDelete.id);
            if (currentBrand) {
                queryClient.setQueryData<Inquiry[]>(inquiryListKey(currentBrand.id), (prev) =>
                    (prev ?? []).filter((inquiry) => inquiry.id !== inquiryToDelete.id),
                );
            }
            showNotification('Inquiry deleted successfully', 'success');
        } catch (error) {
            console.error('Failed to delete inquiry:', error);
            showNotification('Failed to delete inquiry', 'error');
        } finally {
            setIsDeleting(false);
            setDeleteDialogOpen(false);
            setInquiryToDelete(null);
        }
    };

    const handleDeleteCancel = () => {
        setDeleteDialogOpen(false);
        setInquiryToDelete(null);
    };

    const handleCreate = async () => {
        setIsCreating(true);
        try {
            const newInquiryData: CreateInquiryData = {
                first_name: '',
                last_name: '',
                email: `pending_${Date.now()}@temp.com`,
                phone_number: '',
                wedding_date: new Date().toISOString(),
                status: InquiryStatus.NEW,
                notes: '',
                lead_source: '',
                lead_source_details: '',
                event_type_id: null,
            };
            const newInquiry = await inquiriesApi.create(newInquiryData);
            if (currentBrand) {
                void queryClient.invalidateQueries({ queryKey: inquiryListKey(currentBrand.id) });
            }
            window.open(`/inquiry-wizard/preview?inquiry=${newInquiry.id}`, '_blank');
        } catch (error) {
            console.error('Failed to create inquiry:', error);
            showNotification('Failed to create inquiry', 'error');
        } finally {
            setIsCreating(false);
        }
    };

    useEffect(() => {
        if (inquiriesQuery.isError) {
            showNotification('Failed to load inquiries', 'error');
        }
    }, [inquiriesQuery.errorUpdatedAt]);

    /* ---- computed: filtered + sorted inquiries ---- */

    const filteredInquiries = useMemo(() => {
        let result = [...inquiries];

        // Search filter — matches name, email, phone, venue, package
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            result = result.filter(inq => {
                const name = inq.contact?.full_name?.toLowerCase() ?? '';
                const email = inq.contact?.email?.toLowerCase() ?? '';
                const phone = inq.contact?.phone_number?.toLowerCase() ?? '';
                const venue = inq.venue_details?.toLowerCase() ?? '';
                const pkg = inq.selected_package?.name?.toLowerCase() ?? inq.package_contents_snapshot?.package_name?.toLowerCase() ?? '';
                return name.includes(q) || email.includes(q) || phone.includes(q) || venue.includes(q) || pkg.includes(q);
            });
        }

        // Stage filter
        if (stageFilter !== 'all') {
            result = result.filter(inq => (inq.pipeline_stage || 'New Lead') === stageFilter);
        }

        // Sort
        result.sort((a, b) => {
            switch (sortBy) {
                case 'newest':
                    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
                case 'oldest':
                    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
                case 'event_date': {
                    const aDate = a.event_date ? new Date(a.event_date).getTime() : Infinity;
                    const bDate = b.event_date ? new Date(b.event_date).getTime() : Infinity;
                    return aDate - bDate;
                }
                case 'value_high':
                    return (b.primary_quote_total ?? b.primary_estimate_total ?? 0) - (a.primary_quote_total ?? a.primary_estimate_total ?? 0);
                case 'value_low':
                    return (a.primary_quote_total ?? a.primary_estimate_total ?? 0) - (b.primary_quote_total ?? b.primary_estimate_total ?? 0);
                default:
                    return 0;
            }
        });

        return result;
    }, [inquiries, searchQuery, stageFilter, sortBy]);

    /* ---- computed: stage counts (for pills) ---- */

    const stageCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const inq of inquiries) {
            const stage = inq.pipeline_stage || 'New Lead';
            counts[stage] = (counts[stage] || 0) + 1;
        }
        return counts;
    }, [inquiries]);

    /* ---- computed: dynamic pipeline stages ---- */

    const pipelineStages = useMemo(() => buildPipelineStages(inquiries), [inquiries]);

    /* ---- helpers ---- */

    const getInquiryPrice = (inquiry: Inquiry) => {
        const currency = currentBrand?.currency ?? DEFAULT_CURRENCY;
        // Prefer quote total (already includes tax from backend list endpoint)
        if (inquiry.primary_quote_total != null) {
            return { amount: inquiry.primary_quote_total, currency };
        }
        // Fall back to estimate total (already includes tax from backend list endpoint)
        if (inquiry.primary_estimate_total != null) {
            return { amount: inquiry.primary_estimate_total, currency };
        }
        return null;
    };

    /* ================================================================== */
    /*  Render                                                             */
    /* ================================================================== */

    return (
        <Box>
            {/* ===== Header ===== */}
            <Box
                sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 1,
                    mb: { xs: 1.25, md: 3 },
                }}
            >
                <Box sx={{ minWidth: 0 }}>
                    <Typography
                        variant="h4"
                        component="h1"
                        sx={{ fontWeight: 600, fontSize: { xs: '1.35rem', md: undefined }, lineHeight: 1.2 }}
                    >
                        Inquiries
                    </Typography>
                    {!isLoading && (
                        <Typography variant="body2" color="text.secondary" sx={{ mt: { xs: 0.15, md: 0.5 } }}>
                            {filteredInquiries.length === inquiries.length
                                ? `${inquiries.length} inquiries`
                                : `${filteredInquiries.length} of ${inquiries.length} inquiries`}
                        </Typography>
                    )}
                </Box>
                <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    onClick={handleCreate}
                    sx={{ px: { xs: 1.5, md: 3 }, flexShrink: 0, whiteSpace: 'nowrap' }}
                >
                    New Inquiry
                </Button>
            </Box>

            {/* ===== Filter Toolbar ===== */}
            <Box sx={{
                display: 'flex',
                flexWrap: { xs: 'nowrap', md: 'wrap' },
                alignItems: 'center',
                gap: { xs: 0.75, md: 1.5 },
                mb: { xs: 1.25, md: 2.5 },
                p: { xs: 0.85, md: 2 },
                borderRadius: 2,
                bgcolor: 'rgba(16, 18, 24, 0.4)',
                border: '1px solid rgba(52, 58, 68, 0.2)',
            }}>
                {/* Search — autocomplete off so mobile browsers don't silently filter the list */}
                <TextField
                    size="small"
                    name="inquiry-list-search"
                    placeholder="Search name, venue..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoComplete="off"
                    inputProps={{ autoCorrect: 'off', spellCheck: false, 'aria-label': 'Search inquiries' }}
                    InputProps={{
                        startAdornment: (
                            <InputAdornment position="start">
                                <SearchIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                            </InputAdornment>
                        ),
                        ...(searchQuery ? {
                            endAdornment: (
                                <InputAdornment position="end">
                                    <IconButton
                                        size="small"
                                        aria-label="Clear search"
                                        onClick={() => setSearchQuery('')}
                                        edge="end"
                                    >
                                        <CloseIcon sx={{ fontSize: 16 }} />
                                    </IconButton>
                                </InputAdornment>
                            ),
                        } : {}),
                    }}
                    sx={{
                        minWidth: 0,
                        flex: { xs: '1 1 auto', md: '1 1 180px' },
                        maxWidth: { xs: 'none', md: 400 },
                        '& .MuiInputBase-input': {
                            fontSize: { xs: '0.85rem', md: '0.875rem' },
                            py: { xs: 0.85, md: undefined },
                        },
                    }}
                />

                {/* Stage filter — compact select on phone, chips on desktop */}
                <FormControl
                    size="small"
                    sx={{
                        display: { xs: 'flex', md: 'none' },
                        minWidth: 72,
                        flex: '0 1 96px',
                    }}
                >
                    <Select
                        value={stageFilter}
                        onChange={(e) => setStageFilter(e.target.value as PipelineStageKey | 'all')}
                        displayEmpty
                        inputProps={{ 'aria-label': 'Filter by pipeline stage' }}
                        sx={{ fontSize: '0.78rem' }}
                        renderValue={(value) => {
                            if (value === 'all') return 'All';
                            const stage = pipelineStages.find((s) => s.key === value);
                            return stage?.key ?? String(value);
                        }}
                    >
                        <MenuItem value="all">All ({inquiries.length})</MenuItem>
                        {pipelineStages.map((stage) => {
                            const count = stageCounts[stage.key] || 0;
                            if (count === 0) return null;
                            return (
                                <MenuItem key={stage.key} value={stage.key}>
                                    {stage.key} ({count})
                                </MenuItem>
                            );
                        })}
                    </Select>
                </FormControl>

                <Box sx={{ display: { xs: 'none', md: 'flex' }, gap: 0.5, flexWrap: 'wrap' }}>
                    <Chip
                        label={`All (${inquiries.length})`}
                        size="small"
                        variant={stageFilter === 'all' ? 'filled' : 'outlined'}
                        onClick={() => setStageFilter('all')}
                        sx={{
                            fontWeight: 600, fontSize: '0.7rem',
                            ...(stageFilter === 'all' ? { bgcolor: 'rgba(255,255,255,0.12)', color: '#f1f5f9' } : { color: 'text.secondary' }),
                        }}
                    />
                    {pipelineStages.map(stage => {
                        const count = stageCounts[stage.key] || 0;
                        if (count === 0) return null;
                        const isActive = stageFilter === stage.key;
                        return (
                            <Chip
                                key={stage.key}
                                label={`${stage.key} (${count})`}
                                size="small"
                                variant={isActive ? 'filled' : 'outlined'}
                                onClick={() => setStageFilter(isActive ? 'all' : stage.key)}
                                sx={{
                                    fontWeight: 600, fontSize: '0.7rem',
                                    ...(isActive
                                        ? { bgcolor: stage.bg, color: stage.color, border: `1px solid ${stage.border}` }
                                        : { color: 'text.secondary', borderColor: 'rgba(52, 58, 68, 0.3)' }
                                    ),
                                }}
                            />
                        );
                    })}
                </Box>

                {/* Spacer — desktop only so sort sits on the filter row */}
                <Box sx={{ flex: 1, display: { xs: 'none', md: 'block' } }} />

                {/* Sort */}
                <FormControl
                    size="small"
                    sx={{
                        minWidth: { xs: 88, md: 150 },
                        flex: { xs: '0 0 auto', md: '0 0 auto' },
                        width: { md: 150 },
                    }}
                >
                    <Select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortOption)}
                        inputProps={{ 'aria-label': 'Sort inquiries' }}
                        sx={{ fontSize: { xs: '0.78rem', md: '0.8rem' } }}
                        renderValue={(value) => {
                            switch (value as SortOption) {
                                case 'oldest': return 'Oldest';
                                case 'event_date': return 'Event';
                                case 'value_high': return 'High £';
                                case 'value_low': return 'Low £';
                                default: return 'Newest';
                            }
                        }}
                    >
                        <MenuItem value="newest">Newest first</MenuItem>
                        <MenuItem value="oldest">Oldest first</MenuItem>
                        <MenuItem value="event_date">Event date</MenuItem>
                        <MenuItem value="value_high">Value: high → low</MenuItem>
                        <MenuItem value="value_low">Value: low → high</MenuItem>
                    </Select>
                </FormControl>

            </Box>

            {/* ===== Content ===== */}
            {isLoading ? (
                <StudioListSkeleton rows={8} showToolbar={false} />
            ) : inquiries.length === 0 ? (
                <Box sx={{ textAlign: 'center', py: 6 }}>
                    <Typography color="text.secondary" sx={{ mb: 2 }}>No inquiries found</Typography>
                    <Button variant="outlined" startIcon={<AddIcon />} onClick={handleCreate}>
                        Create Your First Inquiry
                    </Button>
                </Box>
            ) : (
                /* ============================================ */
                /*  TABLE VIEW                                   */
                /* ============================================ */
                <StudioTable
                    sectionColor={sectionColors.inquiries}
                    columns={[
                        {
                            key: 'contact',
                            label: 'Contact',
                            flex: 1.5,
                            headerIcon: <PersonIcon />,
                            render: (inquiry) => (
                                <Box sx={{ minWidth: 0 }}>
                                    <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
                                        {inquiry.contact.full_name}
                                    </Typography>
                                    {/* Company stays desktop-only; mobile cards keep a single primary line. */}
                                    {inquiry.contact.company_name ? (
                                        <Typography
                                            variant="caption"
                                            color="text.secondary"
                                            display={{ xs: 'none', md: 'block' }}
                                            noWrap
                                        >
                                            {inquiry.contact.company_name}
                                        </Typography>
                                    ) : null}
                                </Box>
                            ),
                        },
                        {
                            key: 'email',
                            label: 'Email',
                            flex: 1.5,
                            headerIcon: <EmailIcon />,
                            hideOnMobile: true,
                            render: (inquiry) => (
                                <Typography variant="body2" color="text.secondary" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={inquiry.contact.email || undefined}>
                                    {inquiry.contact.email || '-'}
                                </Typography>
                            ),
                        },
                        {
                            key: 'pipeline_stage',
                            label: 'Pipeline Stage',
                            width: 150,
                            headerIcon: <PipelineIcon />,
                            mobileRole: 'status',
                            render: (inquiry) => {
                                const stageConfig = getStageConfig(inquiry.pipeline_stage, pipelineStages);
                                return (
                                    <Chip
                                        label={inquiry.pipeline_stage || 'New Lead'}
                                        size="small"
                                        sx={{
                                            bgcolor: stageConfig.bg, color: stageConfig.color,
                                            border: `1px solid ${stageConfig.border}`,
                                            fontWeight: 600, fontSize: '0.7rem',
                                        }}
                                    />
                                );
                            },
                        },
                        {
                            key: 'status',
                            label: 'Status',
                            width: 120,
                            hideOnMobile: true,
                            render: (inquiry) => {
                                const statusLabel = (inquiry.status || 'New').replace(/_/g, ' ');
                                const stageLabel = inquiry.pipeline_stage || 'New Lead';
                                // Avoid twin "Proposal Sent" (etc.) chips when status mirrors pipeline stage.
                                if (statusLabel.toLowerCase() === stageLabel.toLowerCase()) {
                                    return null;
                                }
                                return (
                                    <Chip
                                        label={statusLabel}
                                        size="small"
                                        sx={{ fontWeight: 600, fontSize: '0.7rem' }}
                                    />
                                );
                            },
                        },
                        {
                            key: 'event_date',
                            label: 'Event Date',
                            width: 130,
                            headerIcon: <EventIcon />,
                            mobileLabel: false,
                            render: (inquiry) => {
                                const dateText = inquiry.event_date
                                    ? new Date(inquiry.event_date).toLocaleDateString()
                                    : '-';
                                const typeText = inquiry.event_type ? humanize(inquiry.event_type) : null;
                                return (
                                    <Typography
                                        variant="body2"
                                        color={inquiry.event_date ? 'text.primary' : 'text.secondary'}
                                        noWrap
                                        title={[dateText, typeText].filter(Boolean).join(' · ')}
                                    >
                                        {dateText}
                                        {typeText ? (
                                            <Box
                                                component="span"
                                                sx={{
                                                    color: 'text.secondary',
                                                    fontWeight: 400,
                                                    display: { xs: 'none', md: 'inline' },
                                                }}
                                            >
                                                {` · ${typeText}`}
                                            </Box>
                                        ) : null}
                                    </Typography>
                                );
                            },
                        },
                        {
                            key: 'guests',
                            label: 'Guests',
                            width: 110,
                            hideOnMobile: true,
                            render: (inquiry) => (
                                <Typography variant="body2" color={inquiry.guest_count ? 'text.primary' : 'text.secondary'}>
                                    {inquiry.guest_count || '-'}
                                </Typography>
                            ),
                        },
                        {
                            key: 'package',
                            label: 'Package',
                            flex: 1,
                            headerIcon: <PackageIcon />,
                            hideOnMobile: true,
                            render: (inquiry) => (
                                <Typography variant="body2" color={inquiry.selected_package || inquiry.package_contents_snapshot?.package_name ? 'text.primary' : 'text.secondary'} noWrap>
                                    {inquiry.selected_package?.name || inquiry.package_contents_snapshot?.package_name || '-'}
                                </Typography>
                            ),
                        },
                        {
                            key: 'price',
                            label: 'Price',
                            width: 110,
                            headerIcon: <AttachMoney />,
                            mobileLabel: false,
                            render: (inquiry) => {
                                const packagePrice = getInquiryPrice(inquiry);
                                return (
                                    <Typography
                                        variant="body2"
                                        color={packagePrice ? 'text.primary' : 'text.secondary'}
                                        noWrap
                                        sx={{ fontWeight: { xs: 600, md: 400 } }}
                                    >
                                        {formatCurrency(packagePrice?.amount, packagePrice?.currency) || '-'}
                                    </Typography>
                                );
                            },
                        },
                        {
                            key: 'venue',
                            label: 'Venue',
                            flex: 1,
                            headerIcon: <PlaceIcon />,
                            hideOnMobile: true,
                            render: (inquiry) =>
                                inquiry.venue_details ? (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
                                        <PlaceIcon sx={{ fontSize: 14, color: 'rgba(255,255,255,0.3)', flexShrink: 0 }} />
                                        <Typography variant="body2" noWrap>{inquiry.venue_details}</Typography>
                                    </Box>
                                ) : (
                                    <Typography variant="body2" color="text.secondary">-</Typography>
                                ),
                        },
                        {
                            key: 'lead_producer',
                            label: 'Lead Producer',
                            width: 140,
                            headerIcon: <PersonIcon />,
                            hideOnMobile: true,
                            render: (inquiry) =>
                                inquiry.lead_producer_name ? (
                                    <Chip
                                        icon={<PersonIcon sx={{ fontSize: 14 }} />}
                                        label={inquiry.lead_producer_name}
                                        size="small"
                                        sx={{
                                            height: 22, fontSize: '0.7rem', fontWeight: 600,
                                            bgcolor: 'rgba(99,102,241,0.1)', color: '#a5b4fc',
                                            '& .MuiChip-icon': { color: '#a5b4fc' },
                                        }}
                                    />
                                ) : (
                                    <Typography variant="body2" color="text.secondary">-</Typography>
                                ),
                        },
                        {
                            key: 'created_at',
                            label: 'Date of Inquiry',
                            width: 120,
                            headerIcon: <AccessTime />,
                            hideOnMobile: true,
                            render: (inquiry) => (
                                <Typography variant="body2" noWrap>{new Date(inquiry.created_at).toLocaleDateString()}</Typography>
                            ),
                        },
                        {
                            key: 'actions',
                            label: '',
                            width: 60,
                            align: 'right',
                            mobileRole: 'actions',
                            render: (inquiry) => (
                                <Box onClick={e => e.stopPropagation()}>
                                    <Tooltip title="Delete inquiry">
                                        <IconButton size="small" color="error" onClick={(e) => handleDeleteClick(e, inquiry)}>
                                            <DeleteIcon fontSize="small" />
                                        </IconButton>
                                    </Tooltip>
                                </Box>
                            ),
                        },
                    ] as StudioColumn<typeof filteredInquiries[number]>[]}
                    rows={filteredInquiries}
                    getRowKey={(inq) => inq.id}
                    onRowHover={(inq) => { if (inq) warmInquiry(inq.id); }}
                    onRowClick={(inq) => handleInquiryClick(inq.id)}
                    emptyMessage="No inquiries match your filters"
                />
            )}



            {/* Delete Confirmation Dialog */}
            <Dialog open={deleteDialogOpen} onClose={handleDeleteCancel} maxWidth="xs" fullWidth>
                <DialogTitle>Delete Inquiry</DialogTitle>
                <DialogContent>
                    <Typography>
                        Are you sure you want to delete the inquiry for{' '}
                        <strong>{inquiryToDelete?.contact.full_name}</strong>?
                        This action cannot be undone.
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleDeleteCancel} disabled={isDeleting}>Cancel</Button>
                    <Button onClick={handleDeleteConfirm} color="error" variant="contained" disabled={isDeleting}>
                        {isDeleting ? 'Deleting...' : 'Delete'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Notification Snackbar */}
            <Snackbar open={!!notification} autoHideDuration={6000} onClose={() => setNotification(null)}>
                <Alert onClose={() => setNotification(null)} severity={notification?.severity || 'info'} sx={{ width: '100%' }}>
                    {notification?.message}
                </Alert>
            </Snackbar>
        </Box>
    );
}
