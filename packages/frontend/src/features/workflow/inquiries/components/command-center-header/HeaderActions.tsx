'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Box, Button, LinearProgress, Tooltip } from '@mui/material';
import { CheckCircle, Close } from '@mui/icons-material';
import { inquiriesApi } from '@/features/workflow/inquiries';
import { inquiryWizardSubmissionsApi } from '@/features/workflow/inquiry-wizard';
import { InquiryStatus } from '@/features/workflow/inquiries/types';
import type { InquiryCrewAvailabilityRow, InquiryEquipmentAvailabilityRow } from '@/features/workflow/inquiries/types';
import { useBrand } from '@/features/platform/brand';
import { WelcomeEmailDialog, type WelcomeEmailDraft } from '../welcome-email-dialog';
import { buildWelcomeDraft } from '../qualify-card/build-welcome-draft';
import type { DiscoveryCallData } from '../qualify-card/types';
import type { HeaderActionsProps } from './types';
import { ContractStatus } from '@/features/finance/contracts/types';

export default function HeaderActions({
    inquiry,
    inquiryTasks,
    submission,
    onRefresh,
    onSnackbar,
    mobilePrimaryOnly = false,
}: HeaderActionsProps) {
    const router = useRouter();

    const [qualifying, setQualifying] = useState(false);
    const [updatingOutcome, setUpdatingOutcome] = useState<null | 'convert' | 'cancel'>(null);
    const [welcomeDialogOpen, setWelcomeDialogOpen] = useState(false);
    const [welcomeDraft, setWelcomeDraft] = useState<WelcomeEmailDraft | null>(null);
    const [welcomeError, setWelcomeError] = useState<string | null>(null);

    const { currentBrand } = useBrand();
    const brandName = currentBrand?.name || 'Our Team';
    const responses = (submission?.responses as Record<string, unknown> | undefined) ?? {};
    const leadProducer = inquiry.lead_producer ?? null;

    const allSubtasks = inquiryTasks.flatMap((task) => task.subtasks ?? []);
    const qualifySubtask = allSubtasks.find((subtask) => subtask.subtask_key === 'mark_inquiry_qualified');
    const welcomeSubtask = allSubtasks.find((subtask) => subtask.subtask_key === 'send_welcome_response');
    const discoveryCallSubtask = allSubtasks.find((subtask) => subtask.subtask_key === 'schedule_discovery_call');
    const isQualified = qualifySubtask?.status === 'Completed';
    const isWelcomeSent = welcomeSubtask?.status === 'Completed';
    const canQualify = !!qualifySubtask && !!discoveryCallSubtask && discoveryCallSubtask.status === 'Completed' && !(isQualified && isWelcomeSent) && !!inquiry.contact?.email;
    const hasPackage = Boolean(inquiry.selected_package_id || inquiry.source_package_id);
    const hasAcceptedProposal = (inquiry.proposals ?? []).some((proposal) => proposal.status === 'Accepted');
    const hasSignedContract = (inquiry.contracts ?? []).some((contract) => contract.status === ContractStatus.SIGNED);
    const convertBlockedReason = !hasPackage
        ? 'Select a package before converting'
        : !hasAcceptedProposal
            ? 'Wait until the client accepts a proposal'
            : !hasSignedContract
                ? 'Wait until the contract is signed'
                : null;

    const missingDataQuestions = useMemo(() => {
        const lines: string[] = [];
        if (!inquiry.event_date) lines.push('Could you confirm your event date?');
        if (!inquiry.venue_details && !inquiry.venue_address) lines.push('Do you already have a venue in mind?');
        if (!inquiry.budget_range && !responses.guest_count && responses.guest_count_state !== 'unknown') lines.push('Approximately how many guests are expected?');
        return lines;
    }, [inquiry, responses.guest_count]);

    const handleQualify = async () => {
        if (!canQualify || qualifying) return;
        setQualifying(true);
        setWelcomeError(null);

        let portalUrl: string | null = null;
        let discoveryCall: DiscoveryCallData = null;
        let crew: InquiryCrewAvailabilityRow[] = [];
        let equipment: InquiryEquipmentAvailabilityRow[] = [];
        try {
            const [portalResult, callResult, crewResult, equipmentResult] = await Promise.allSettled([
                inquiryWizardSubmissionsApi.generatePortalToken(inquiry.id),
                inquiriesApi.getDiscoveryCall(inquiry.id),
                inquiriesApi.getCrewAvailability(inquiry.id),
                inquiriesApi.getEquipmentAvailability(inquiry.id),
            ]);
            if (portalResult.status === 'fulfilled' && portalResult.value?.portal_token) {
                portalUrl = `${window.location.origin}/portal/${portalResult.value.portal_token}`;
            }
            if (callResult.status === 'fulfilled') discoveryCall = callResult.value;
            if (crewResult.status === 'fulfilled') crew = crewResult.value.rows;
            if (equipmentResult.status === 'fulfilled') equipment = equipmentResult.value.rows;
        } catch {
            // Non-fatal
        } finally {
            setQualifying(false);
        }

        const draft = buildWelcomeDraft(
            inquiry,
            leadProducer,
            missingDataQuestions,
            brandName,
            Number(currentBrand?.default_tax_rate ?? 0),
            portalUrl,
            discoveryCall,
            String(responses.discovery_call_interest ?? ''),
            crew,
            equipment,
        );
        if (!draft) {
            onSnackbar('Inquiry contact email is required before sending welcome response');
            return;
        }
        setWelcomeDraft(draft);
        setWelcomeDialogOpen(true);
    };

    const handleConfirmWelcome = async () => {
        if (!welcomeDraft) return;
        try {
            setWelcomeError(null);
            setQualifying(true);
            if (qualifySubtask && qualifySubtask.status !== 'Completed') {
                await inquiriesApi.inquiryTasks.toggleSubtask(inquiry.id, qualifySubtask.id);
            }
            if (welcomeSubtask && welcomeSubtask.status !== 'Completed') {
                await inquiriesApi.inquiryTasks.toggleSubtask(inquiry.id, welcomeSubtask.id);
            }
            await onRefresh();
            setWelcomeDialogOpen(false);
            onSnackbar('Inquiry qualified & welcome sent');
            const subject = encodeURIComponent(welcomeDraft.subject);
            const body = encodeURIComponent(welcomeDraft.body);
            const mailto = `mailto:${encodeURIComponent(welcomeDraft.recipientEmail)}?subject=${subject}&body=${body}`;
            const opened = window.open(mailto, '_blank');
            if (!opened) window.location.href = mailto;
        } catch {
            setWelcomeError('Unable to send welcome response');
            onSnackbar('Failed to qualify inquiry');
        } finally {
            setQualifying(false);
        }
    };



    const handleSetOutcome = async (status: InquiryStatus.WON | InquiryStatus.LOST) => {
        if (updatingOutcome) return;
        try {
            setUpdatingOutcome(status === InquiryStatus.WON ? 'convert' : 'cancel');
            if (status === InquiryStatus.WON) {
                const { projectId } = await inquiriesApi.convert(inquiry.id);
                onSnackbar('Inquiry converted to project');
                router.push(`/projects/${projectId}`);
            } else {
                await inquiriesApi.update(inquiry.id, { status });
                onSnackbar('Inquiry cancelled');
                await onRefresh();
            }
        } catch (err) {
            const raw = err instanceof Error ? err.message : '';
            let message = status === InquiryStatus.WON ? 'Failed to convert inquiry' : 'Failed to cancel inquiry';
            try {
                const parsed = JSON.parse(raw) as { message?: string | string[] };
                if (typeof parsed.message === 'string' && parsed.message) message = parsed.message;
                else if (Array.isArray(parsed.message) && parsed.message[0]) message = parsed.message[0];
            } catch {
                if (raw) message = raw;
            }
            onSnackbar(message);
        } finally {
            setUpdatingOutcome(null);
        }
    };

    const primarySx = mobilePrimaryOnly
        ? {
            width: '100%',
            fontSize: '0.8rem',
            fontWeight: 700,
            borderRadius: 2,
            textTransform: 'none' as const,
            px: 1.5,
            py: 0.85,
        }
        : {
            fontSize: { xs: '0.68rem', md: '0.72rem' },
            fontWeight: 700,
            borderRadius: 2,
            textTransform: 'none' as const,
            px: { xs: 1.1, md: 1.5 },
            py: 0.45,
        };

    return (
        <Box
            sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                width: mobilePrimaryOnly ? '100%' : 'auto',
                flexWrap: mobilePrimaryOnly ? 'nowrap' : 'wrap',
            }}
        >
            {/* Qualify only while still open — booked / converted inquiries use Open project. */}
            {!inquiry.project_id
                && inquiry.status !== InquiryStatus.WON
                && !(isQualified && isWelcomeSent) && (
                <Button
                    id="qualify-respond-section"
                    variant="contained"
                    size="small"
                    startIcon={
                        qualifying
                            ? <LinearProgress sx={{ width: 14 }} />
                            : <CheckCircle sx={{ fontSize: 14 }} />
                    }
                    disabled={qualifying || !canQualify}
                    onClick={handleQualify}
                    sx={{
                        background: 'linear-gradient(135deg, #6366f1, #7c3aed)',
                        color: '#eef2ff',
                        border: '1px solid rgba(129, 140, 248, 0.45)',
                        boxShadow: '0 2px 8px rgba(99, 102, 241, 0.24)',
                        '&:hover': {
                            background: 'linear-gradient(135deg, #4f46e5, #6d28d9)',
                        },
                        '&.Mui-disabled': {
                            opacity: 0.6,
                        },
                        ...primarySx,
                    }}
                >
                    Mark Qualified
                </Button>
            )}

            {inquiry.project_id && (
                <Button
                    href={`/projects/${inquiry.project_id}`}
                    variant="contained"
                    size="small"
                    sx={primarySx}
                >
                    Open project
                </Button>
            )}

            {!inquiry.project_id && (isQualified && isWelcomeSent || !convertBlockedReason) && (
                <>
                    <Tooltip title={convertBlockedReason ?? 'Convert this booked inquiry into a project'}>
                        <span style={mobilePrimaryOnly ? { width: '100%', display: 'block' } : undefined}>
                            <Button
                                id="qualify-respond-section"
                                variant="contained"
                                size="small"
                                startIcon={updatingOutcome === 'convert' ? <LinearProgress sx={{ width: 14 }} /> : <CheckCircle sx={{ fontSize: 14 }} />}
                                disabled={updatingOutcome !== null || Boolean(convertBlockedReason)}
                                onClick={() => handleSetOutcome(InquiryStatus.WON)}
                        sx={{
                            background: 'linear-gradient(135deg, #10b981, #14b8a6)',
                            color: '#ecfeff',
                            border: '1px solid rgba(20, 184, 166, 0.42)',
                            boxShadow: '0 2px 8px rgba(16, 185, 129, 0.24)',
                            '&:hover': {
                                background: 'linear-gradient(135deg, #059669, #0d9488)',
                            },
                            ...primarySx,
                        }}
                    >
                        Convert
                            </Button>
                        </span>
                    </Tooltip>
                    {!mobilePrimaryOnly && (
                        <Button
                            variant="outlined"
                            size="small"
                            startIcon={updatingOutcome === 'cancel' ? <LinearProgress sx={{ width: 14 }} /> : <Close sx={{ fontSize: 14 }} />}
                            disabled={updatingOutcome !== null}
                            onClick={() => handleSetOutcome(InquiryStatus.LOST)}
                            sx={{
                                borderColor: 'rgba(244, 63, 94, 0.35)',
                                color: '#fb7185',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                borderRadius: 2,
                                textTransform: 'none',
                                px: 1.5,
                                py: 0.5,
                                '&:hover': {
                                    bgcolor: 'rgba(244, 63, 94, 0.08)',
                                    borderColor: 'rgba(244, 63, 94, 0.5)',
                                },
                            }}
                        >
                            Cancel
                        </Button>
                    )}
                </>
            )}

            <WelcomeEmailDialog
                open={welcomeDialogOpen}
                onClose={() => setWelcomeDialogOpen(false)}
                draft={welcomeDraft}
                onDraftChange={setWelcomeDraft}
                onConfirm={handleConfirmWelcome}
                loading={qualifying}
                error={welcomeError}
            />
        </Box>
    );
}
