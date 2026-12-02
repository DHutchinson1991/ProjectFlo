'use client';

import React from 'react';
import { Box, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { inquiryWizardSubmissionsApi } from '@/features/workflow/inquiry-wizard';
import { discoveryQuestionnaireKeys } from '@/features/workflow/inquiry-wizard/constants/query-keys';
import { readDiscoveryNextAction } from '@/features/workflow/inquiry-wizard/selectors/discovery-questionnaire-record';
import { useBrand } from '@/features/platform/brand';

function formatFollowUp(isoDate: string): string {
    const [year, month, day] = isoDate.split('-').map(Number);
    if (!year || !month || !day) return isoDate;
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    });
}

/** Shows the questionnaire's agreed next step. It does not send or price anything. */
export default function DiscoveryNextAction({ inquiryId }: { inquiryId: number }) {
    const { currentBrand } = useBrand();
    const brandId = currentBrand?.id ? String(currentBrand.id) : '';

    const { data: submission } = useQuery({
        queryKey: discoveryQuestionnaireKeys.submission(brandId, inquiryId),
        queryFn: () => inquiryWizardSubmissionsApi.getSingleByInquiryId(inquiryId, 'DISCOVERY_CALL'),
        enabled: Boolean(brandId && inquiryId),
    });

    const next = readDiscoveryNextAction(submission?.sentiment);
    if (!next.summary) return null;

    return (
        <Box
            sx={{
                px: { xs: 1.25, md: 2.5 },
                py: { xs: 0.55, md: 1.25 },
                borderTop: '1px solid rgba(245,158,11,0.15)',
                bgcolor: 'rgba(245,158,11,0.06)',
                display: 'flex',
                alignItems: 'baseline',
                gap: { xs: 1, md: 1.5 },
                flexWrap: 'wrap',
            }}
        >
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#f59e0b' }}>
                Agreed follow-up
            </Typography>
            <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, color: '#f8fafc' }}>
                {next.steps.join(' · ')}
            </Typography>
            {next.followUpDate && (
                <Typography sx={{ fontSize: '0.78rem', color: '#cbd5e1' }}>
                    Follow up {formatFollowUp(next.followUpDate)}
                </Typography>
            )}
        </Box>
    );
}
