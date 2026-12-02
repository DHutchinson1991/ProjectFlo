'use client';

import React, { useState, useEffect } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useBrand } from '@/features/platform/brand';
import {
    Box,
    Typography,
    CircularProgress,
    Alert,
    Snackbar,
    Tabs,
    Tab,
} from '@mui/material';
import { Assignment } from '@mui/icons-material';
import { Inquiry, InquiryTask } from '@/features/workflow/inquiries/types';
import type { InquiryWizardSubmission } from '@/features/workflow/inquiry-wizard';
import { inquiriesApi } from '@/features/workflow/inquiries';
import { taskLibraryApi } from '@/features/catalog/task-library';
import { inquiryWizardSubmissionsApi } from '@/features/workflow/inquiry-wizard';
import { calendarApi, type BackendUserAccount } from '@/features/workflow/calendar/api';
import { DEFAULT_CURRENCY } from '@projectflo/shared';
import { discoveryQuestionnaireKeys } from '@/features/workflow/inquiry-wizard/constants/query-keys';

import {
    getConversionScore,
    getDaysInPipeline,
    getActivePhaseFromTasks,
    buildPipelineTasks,
    buildPipelineTasksFromInquiry,
    WORKFLOW_PHASES,
} from '../lib';
import type { PipelineTask } from '../lib';

import {
    CommandCenterHeader,
} from '../components';
import {
    DiscoveryTab,
} from '../components/tabs';
import OverviewWorkspace from '../components/tabs/OverviewWorkspace';
import CommercialWorkspace from '../components/tabs/CommercialWorkspace';
import EventPlanWorkspace from '../components/tabs/EventPlanWorkspace';
import ContentWorkspace from '../components/tabs/ContentWorkspace';
import type { CommercialStep, InquiryTabId } from '../components/tabs';
import {
    parseCommercialStep,
    parseInquiryTab,
    workspaceForSection,
    readBookingStage,
    readCommercialHeadline,
    readInquiryGaps,
    readInquiryNextAction,
    readWorkingQuote,
} from '../lib/inquiry-workspace';
import { readDiscoveryQuestionnaireDisplay } from '@/features/workflow/inquiry-wizard/selectors/discovery-questionnaire-record';


/* ================================================================== */
/*  InquiryDetailScreen — slim orchestrator                           */
/* ================================================================== */
export default function InquiryDetailScreen() {
    const params = useParams();
    const router = useRouter();
    const pathname = usePathname();
    const inquiryId = parseInt(params.id as string);
    const { currentBrand } = useBrand();

    /* ---- core state ---- */
    const [inquiry, setInquiry] = useState<Inquiry | null>(null);
    const [inquiryWizardSubmission, setInquiryWizardSubmission] =
        useState<InquiryWizardSubmission | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({ open: false, message: '', severity: 'success' });
    const [activeTab, setActiveTab] = useState<InquiryTabId>('overview');
    const [commercialStep, setCommercialStep] = useState<CommercialStep>('package');

    const [pipelineTasks, setPipelineTasks] = useState<PipelineTask[]>([]);
    const [inquiryTasksData, setInquiryTasksData] = useState<InquiryTask[]>([]);
    const [hasRealTasks, setHasRealTasks] = useState(false);
    const [crew, setCrew] = useState<BackendUserAccount[]>([]);

    /* ---- data loading ---- */
    useEffect(() => {
        loadInquiry();
    }, [inquiryId]);

    useEffect(() => {
        if (currentBrand?.id) {
            loadPipelineTasks();
            loadCrew();
        }
    }, [inquiryId, currentBrand?.id]);

    const loadInquiry = async (showLoading = true) => {
        try {
            if (showLoading) setLoading(true);
            const data = await inquiriesApi.getById(inquiryId);
            setInquiry(data);

            try {
                const submission = await inquiryWizardSubmissionsApi.getSingleByInquiryId(inquiryId, 'INTAKE');
                setInquiryWizardSubmission(submission || null);
            } catch {
                setInquiryWizardSubmission(null);
            }
        } catch (err) {
            console.error('Error loading inquiry:', err);
            setError('Failed to load inquiry details');
        } finally {
            if (showLoading) setLoading(false);
        }
    };

    const loadCrew = async () => {
        try {
            const data = await calendarApi.getUserAccounts();
            setCrew(data);
        } catch (err) {
            console.error('Error loading user accounts:', err);
        }
    };

    const loadPipelineTasks = async () => {
        // Try loading existing real tasks
        try {
            const inquiryTasks: InquiryTask[] = await inquiriesApi.inquiryTasks.getAll(inquiryId);
            if (!Array.isArray(inquiryTasks)) return;
            if (inquiryTasks.length > 0) {
                setInquiryTasksData(inquiryTasks);
                setPipelineTasks(buildPipelineTasksFromInquiry(inquiryTasks));
                setHasRealTasks(true);
                return;
            }
        } catch (err) {
            console.error('Error loading inquiry tasks:', err);
            return;
        }

        // Confirmed empty — try auto-generating from task library
        try {
            const generated: InquiryTask[] = await inquiriesApi.inquiryTasks.generate(inquiryId);
            if (generated.length > 0) {
                setInquiryTasksData(generated);
                setPipelineTasks(buildPipelineTasksFromInquiry(generated));
                setHasRealTasks(true);
                return;
            }
        } catch (err) {
            console.error('Error generating inquiry tasks:', err);
        }

        // Fallback: show read-only task library templates
        try {
            const grouped = await taskLibraryApi.getGroupedByPhase();
            const inquiryPhaseTasks = grouped['Inquiry'] ?? [];
            const bookingPhaseTasks = grouped['Booking'] ?? [];
            setInquiryTasksData([]);
            setPipelineTasks(buildPipelineTasks([...inquiryPhaseTasks, ...bookingPhaseTasks]));
        } catch (err) {
            console.error('Error loading fallback pipeline tasks:', err);
            setInquiryTasksData([]);
            setPipelineTasks([]);
        }

        setHasRealTasks(false);
    };

    const handleRefresh = async () => {
        await Promise.all([loadInquiry(false), loadPipelineTasks()]);
    };

    const openWorkspace = (tab: InquiryTabId, step?: CommercialStep) => {
        setActiveTab(tab);
        const nextStep = step ?? commercialStep;
        if (step) setCommercialStep(step);
        const search = new URLSearchParams(window.location.search);
        search.set('tab', tab);
        if (tab === 'booking') search.set('step', nextStep);
        else search.delete('step');
        const hash = window.location.hash;
        const nextUrl = `${pathname}?${search.toString()}${hash}`;
        const currentUrl = `${pathname}?${new URLSearchParams(window.location.search).toString()}${window.location.hash}`;
        if (nextUrl !== currentUrl) router.push(nextUrl, { scroll: false });
    };

    useEffect(() => {
        const syncFromUrl = () => {
            const search = new URLSearchParams(window.location.search);
            const rawTab = search.get('tab');
            setActiveTab(parseInquiryTab(rawTab));
            setCommercialStep(rawTab === 'proposal' && !search.get('step')
                ? 'proposal'
                : parseCommercialStep(search.get('step')));
            const hash = window.location.hash?.replace(/^#/, '');
            if (!hash) return;
            const target = workspaceForSection(hash);
            if (target) {
                setActiveTab(target.tab);
                if (target.step) setCommercialStep(target.step);
            }
            requestAnimationFrame(() => {
                document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        };

        syncFromUrl();
        window.addEventListener('popstate', syncFromUrl);
        window.addEventListener('hashchange', syncFromUrl);
        return () => {
            window.removeEventListener('popstate', syncFromUrl);
            window.removeEventListener('hashchange', syncFromUrl);
        };
    }, []);

    const brandKey = currentBrand?.id ? String(currentBrand.id) : '';
    const discoveryQuery = useQuery({
        queryKey: discoveryQuestionnaireKeys.submission(brandKey, inquiryId),
        queryFn: () => inquiryWizardSubmissionsApi.getSingleByInquiryId(inquiryId, 'DISCOVERY_CALL'),
        enabled: Boolean(brandKey && inquiryId),
    });
    const columnQuery = useQuery({
        queryKey: ['workflow', 'inquiries', inquiryId, 'column'],
        queryFn: () => inquiriesApi.getColumn(inquiryId),
        enabled: Number.isFinite(inquiryId),
    });

    /* ---- loading / error guards ---- */
    if (loading) {
        return (
            <Box sx={{ width: '100%', py: { xs: 3, md: 4 } }}>
                <Box display="flex" flexDirection="column" justifyContent="center" alignItems="center" minHeight="400px" gap={2}>
                    <Box sx={{ position: 'relative' }}>
                        <CircularProgress size={48} thickness={3} sx={{ color: '#3b82f6' }} />
                        <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Assignment sx={{ fontSize: 20, color: '#3b82f640' }} />
                        </Box>
                    </Box>
                    <Typography sx={{ color: '#64748b', fontSize: '0.85rem', fontWeight: 500 }}>Loading inquiry...</Typography>
                </Box>
            </Box>
        );
    }

    if (error) return <Box sx={{ width: '100%', py: { xs: 3, md: 4 } }}><Alert severity="error">{error}</Alert></Box>;
    if (!inquiry) return <Box sx={{ width: '100%', py: { xs: 3, md: 4 } }}><Alert severity="warning">Inquiry not found</Alert></Box>;

    /* ---- computed values ---- */
    const currentPhase = getActivePhaseFromTasks(pipelineTasks, inquiry);

    const conversionData = getConversionScore(inquiry);
    const daysInPipeline = getDaysInPipeline(inquiry);
    const fallbackCurrency = currentBrand?.currency ?? DEFAULT_CURRENCY;
    const headline = readCommercialHeadline({
        quotes: inquiry.quotes,
        estimates: inquiry.estimates,
        packageSelected: Boolean(inquiry.selected_package_id),
        packageCurrency: inquiry.selected_package?.currency,
        fallbackCurrency,
    });
    const workingQuote = readWorkingQuote(inquiry.quotes);
    const proposalSent = (inquiry.proposals ?? []).some((proposal) => proposal.status === 'Sent' || proposal.status === 'Accepted');
    const proposalAccepted = (inquiry.proposals ?? []).some((proposal) => proposal.status === 'Accepted');
    const contractSigned = (inquiry.contracts ?? []).some((contract) => contract.status === 'Signed');
    const stage = readBookingStage({
        projectId: inquiry.project_id,
        status: inquiry.status,
        packageSelected: Boolean(inquiry.selected_package_id),
        hasEstimate: (inquiry.estimates?.length ?? 0) > 0,
        hasWorkingQuote: Boolean(workingQuote),
        proposalSent,
        proposalAccepted,
        contractSigned,
    });
    const dateIsExact = inquiry.date_state === 'Exact' && Boolean(inquiry.event_date);
    const discoveryRecord = discoveryQuery.data && typeof discoveryQuery.data === 'object' && 'id' in discoveryQuery.data
        ? discoveryQuery.data
        : null;
    const discoveryComplete = readDiscoveryQuestionnaireDisplay(Boolean(discoveryRecord), discoveryRecord?.status) === 'completed';
    const venueNeedsAttention = [columnQuery.data?.ceremony, columnQuery.data?.reception].some((place) =>
        place?.kind === 'choice' || place?.identity === 'needs_review' || place?.identity === 'discrepancy',
    );
    const nextAction = readInquiryNextAction({
        projectId: inquiry.project_id,
        dateIsExact,
        venueNeedsAttention,
        discoveryComplete,
        packageSelected: Boolean(inquiry.selected_package_id),
        hasEstimate: (inquiry.estimates?.length ?? 0) > 0,
        hasWorkingQuote: Boolean(workingQuote),
        proposalSent,
        proposalAccepted,
        contractSigned,
    });
    const ceremony = columnQuery.data?.ceremony;
    const reception = columnQuery.data?.reception;
    const dateState = inquiry.date_state === 'Exact'
        ? 'exact'
        : inquiry.date_state === 'Unknown'
            ? 'unknown'
            : inquiry.date_state === 'Approximate'
                ? 'approximate'
                : 'missing';
    const gaps = readInquiryGaps({
        hasCustomer: Boolean(inquiry.contact?.first_name),
        dateState,
        ceremonyKnown: Boolean(ceremony?.customerText || ceremony?.name || (ceremony && ceremony.kind !== 'unknown')),
        receptionKnown: columnQuery.data?.receptionState === 'same'
            || columnQuery.data?.receptionState === 'unsure'
            || Boolean(reception?.customerText || reception?.name),
        discoveryComplete,
        packageSelected: Boolean(inquiry.selected_package_id),
        hasWorkingQuote: Boolean(workingQuote),
        proposalAccepted,
        contractSigned,
        projectId: inquiry.project_id,
    }).filter((gap) => gap.label !== nextAction.title);

    /* ---- helpers for phase lookup ---- */
    const phaseColor = (id: string) => WORKFLOW_PHASES.find((p) => p.id === id)?.color;

    /* ---- render ---- */
    return (
        // Studio layout already pads the content column — avoid a second p:3 that drops the header.
        <Box sx={{ minHeight: '100%', pb: { xs: 4, md: 8 } }}>
            {/* --- COMMAND CENTER HEADER --- */}
            <CommandCenterHeader
                inquiry={inquiry}
                inquiryTasks={inquiryTasksData}
                inquiryWizardSubmission={inquiryWizardSubmission}
                conversionData={conversionData}
                daysInPipeline={daysInPipeline}
                headline={headline}
                stage={stage}
                onRefresh={handleRefresh}
                onSnackbar={(msg) => setSnackbar({ open: true, message: msg, severity: 'success' })}
            />

            {/* --- TABS & CONTENT --- */}
            <Box sx={{ mb: { xs: 2, md: 3 } }}>
                <Tabs
                    value={activeTab}
                    onChange={(_, newValue: InquiryTabId) => openWorkspace(newValue)}
                    variant="scrollable"
                    scrollButtons="auto"
                    sx={{
                        borderBottom: '1px solid rgba(148, 163, 184, 0.12)',
                        minHeight: { xs: 40, md: 44 },
                        '& .MuiTab-root': {
                            textTransform: 'none',
                            fontSize: { xs: '0.85rem', md: '0.95rem' },
                            fontWeight: 600,
                            color: '#64748b',
                            minHeight: { xs: 40, md: 44 },
                            px: { xs: 1.25, md: 2 },
                            '&.Mui-selected': {
                                color: '#3b82f6',
                            },
                        },
                        '& .MuiTabs-indicator': {
                            height: 3,
                            backgroundColor: '#3b82f6',
                        },
                    }}
                >
                    <Tab label="Inquiry Dashboard" value="overview" />
                    <Tab label="Discovery" value="discovery" />
                    <Tab label="Event Plan" value="event-plan" />
                    <Tab label="Content" value="content" />
                    <Tab label="Booking" value="booking" />
                </Tabs>
            </Box>

            {activeTab === 'overview' && (
                <OverviewWorkspace
                    inquiry={inquiry}
                    onRefresh={handleRefresh}
                    inquiryTasks={inquiryTasksData}
                    submission={inquiryWizardSubmission}
                    currentPhase={currentPhase}
                    phaseColor={phaseColor}
                    onTasksChanged={loadPipelineTasks}
                    onScheduleClick={() => openWorkspace('event-plan')}
                    nextAction={nextAction}
                    headline={headline}
                    stage={stage}
                    dateIsExact={dateIsExact}
                    gaps={gaps}
                    onOpen={openWorkspace}
                />
            )}

            {activeTab === 'discovery' && (
                <DiscoveryTab
                    inquiry={inquiry}
                    onRefresh={handleRefresh}
                    currentPhase={currentPhase}
                    intakeSubmission={inquiryWizardSubmission}
                />
            )}

            {activeTab === 'event-plan' && (
                <EventPlanWorkspace
                    inquiry={inquiry}
                    onRefresh={handleRefresh}
                    inquiryTasks={inquiryTasksData}
                    submission={inquiryWizardSubmission}
                    currentPhase={currentPhase}
                    phaseColor={phaseColor}
                    onTasksChanged={loadPipelineTasks}
                    onScheduleClick={() => openWorkspace('event-plan')}
                    dateIsExact={dateIsExact}
                    dateLabel={inquiry.date_state === 'Approximate' ? 'approximate' : 'unknown'}
                    packageId={inquiry.selected_package_id ?? null}
                />
            )}

            {activeTab === 'content' && (
                <ContentWorkspace inquiry={inquiry} onRefresh={handleRefresh} />
            )}

            {activeTab === 'booking' && (
                <CommercialWorkspace
                    inquiry={inquiry}
                    onRefresh={handleRefresh}
                    currentPhase={currentPhase}
                    phaseColor={phaseColor}
                    submission={inquiryWizardSubmission}
                    step={commercialStep}
                    headline={headline}
                    stage={stage}
                    nextAction={nextAction}
                    onStep={(step) => openWorkspace('booking', step)}
                    onOpenEventPlan={() => openWorkspace('event-plan')}
                />
            )}

            {/* --- SNACKBAR --- */}
            <Snackbar
                open={snackbar.open}
                autoHideDuration={4000}
                onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
                message={snackbar.message}
            />
        </Box>
    );
}
