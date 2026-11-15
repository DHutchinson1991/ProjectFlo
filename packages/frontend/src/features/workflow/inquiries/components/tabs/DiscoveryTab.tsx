'use client';

import React, { useCallback, useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Stack, Typography } from '@mui/material';
import { ExpandMore } from '@mui/icons-material';
import { useBrand } from '@/features/platform/brand';
import { useAuth } from '@/features/platform/auth';
import {
    DiscoveryQuestionnaireFormDialog,
    inquiryWizardSubmissionsApi,
} from '@/features/workflow/inquiry-wizard';
import type { InquiryWizardSubmission } from '@/features/workflow/inquiry-wizard';
import { DiscoveryCallCard } from '..';
import { readDiscoveryQuestionnaireDisplay } from '@/features/workflow/inquiry-wizard/selectors/discovery-questionnaire-record';
import type { InquiryTabProps } from './types';

interface DiscoveryTabProps extends InquiryTabProps {
    currentPhase: string;
    intakeSubmission: InquiryWizardSubmission | null;
}

export default function DiscoveryTab({
    inquiry,
    onRefresh,
    currentPhase,
    intakeSubmission,
}: DiscoveryTabProps) {
    const { currentBrand } = useBrand();
    const { user } = useAuth();
    const [submission, setSubmission] = useState<InquiryWizardSubmission | null>(null);
    const [loaded, setLoaded] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    const fetchSubmission = useCallback(async () => {
        if (!inquiry?.id) return;
        try {
            const next = await inquiryWizardSubmissionsApi.getSingleByInquiryId(inquiry.id, 'DISCOVERY_CALL');
            setSubmission(next && typeof next === 'object' && 'id' in next ? next : null);
        } catch {
            setSubmission(null);
        } finally {
            setLoaded(true);
        }
    }, [inquiry?.id]);

    React.useEffect(() => { void fetchSubmission(); }, [fetchSubmission]);

    const display = readDiscoveryQuestionnaireDisplay(Boolean(submission), submission?.status);
    const dateIsExact = inquiry.date_state === 'Exact' && Boolean(inquiry.event_date);

    return (
        <Stack spacing={2}>
            <Box>
                <Typography sx={{ color: '#f8fafc', fontWeight: 700, fontSize: '1.05rem' }}>
                    Discovery
                </Typography>
                <Typography sx={{ color: '#94a3b8', fontSize: '0.85rem', mt: 0.5, maxWidth: 720 }}>
                    Record this during a call, a visit, or from notes the customer already sent. An appointment is optional. Save draft keeps the questionnaire open. Mark complete is the only action that finishes the Discovery Call task.
                </Typography>
                <Typography sx={{ color: '#64748b', fontSize: '0.78rem', mt: 0.75 }}>
                    Status: {display === 'completed' ? 'Completed' : display === 'draft' ? 'Draft' : 'Not started'}
                </Typography>
            </Box>

            {notice && <Alert severity="success" onClose={() => setNotice(null)}>{notice}</Alert>}

            <Box id="discovery-questionnaire-section">
                {loaded && (
                    <DiscoveryQuestionnaireFormDialog
                        embedded
                        open
                        onClose={() => undefined}
                        inquiryId={inquiry.id}
                        brandId={currentBrand?.id ?? 0}
                        customerName={inquiry.contact?.first_name || 'there'}
                        producerName={inquiry.lead_producer?.name || [user?.first_name, user?.last_name].filter(Boolean).join(' ') || ''}
                        brandName={currentBrand?.name || ''}
                        venueName={inquiry.venue_details || ''}
                        weddingDate={dateIsExact ? String(inquiry.event_date) : ''}
                        packageName={inquiry.selected_package?.name || inquiry.package_contents_snapshot?.package_name || ''}
                        budgetRange={inquiry.budget_range || ''}
                        estimateTotal={inquiry.primary_estimate_total ?? null}
                        currency={inquiry.selected_package?.currency || inquiry.package_contents_snapshot?.currency || ''}
                        existingSubmission={submission}
                        onSubmitted={async (saved) => {
                            setNotice(saved.status === 'submitted' || saved.status === 'completed'
                                ? 'Discovery marked complete.'
                                : 'Draft saved. Discovery is still open.');
                            await fetchSubmission();
                            await onRefresh();
                        }}
                    />
                )}
            </Box>

            <Accordion
                id="calls-section"
                disableGutters
                elevation={0}
                sx={{
                    bgcolor: 'rgba(15,18,28,0.72)',
                    border: '1px solid rgba(148,163,184,0.14)',
                    borderRadius: '8px !important',
                    '&:before': { display: 'none' },
                }}
            >
                <AccordionSummary expandIcon={<ExpandMore sx={{ color: '#94a3b8' }} />}>
                    <Box>
                        <Typography sx={{ color: '#f8fafc', fontWeight: 700, fontSize: '0.92rem' }}>Discovery call</Typography>
                        <Typography sx={{ color: '#94a3b8', fontSize: '0.78rem' }}>Optional. Record the questionnaire without booking an appointment.</Typography>
                    </Box>
                </AccordionSummary>
                <AccordionDetails>
                    <DiscoveryCallCard
                        inquiry={inquiry}
                        onRefresh={onRefresh}
                        isActive={currentPhase === 'calls'}
                        activeColor="#3b82f6"
                        submission={intakeSubmission}
                    />
                </AccordionDetails>
            </Accordion>
        </Stack>
    );
}
