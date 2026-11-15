'use client';

import React from 'react';
import { Box } from '@mui/material';
import { useBrand } from '@/features/platform/brand';
import ContactInfo from './ContactInfo';
import MetricsPills from './MetricsPills';
import HeaderActions from './HeaderActions';
import DealReadinessBar from './DealReadinessBar';
import DiscoveryNextAction from './DiscoveryNextAction';
import type { CommandCenterHeaderProps } from './types';

export type { CommandCenterHeaderProps } from './types';

export default function CommandCenterHeader({
    inquiry,
    inquiryTasks,
    inquiryWizardSubmission,
    conversionData,
    headline,
    stage,
    onRefresh,
    onSnackbar,
}: CommandCenterHeaderProps) {
    const { currentBrand } = useBrand();
    const validityDays = currentBrand?.inquiry_validity_days ?? 14;

    return (
        <Box
            sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 0,
                mb: 2,
                borderRadius: 3,
                bgcolor: 'rgba(15, 18, 28, 0.92)',
                border: '1px solid rgba(148, 163, 184, 0.14)',
                overflow: 'hidden',
            }}
        >
            {/* ===== TOP ROW: Identity + Contact + Metrics + Actions ===== */}
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 2,
                    px: 2.5,
                    py: 2,
                }}
            >
                {/* Contact info (avatar + name + email + phone) */}
                <ContactInfo
                    inquiry={inquiry}
                    conversionData={conversionData}
                    onRefresh={onRefresh}
                    onSnackbar={onSnackbar}
                />

                {/* Right side: metrics pills + action buttons */}
                <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, ml: 'auto' }}>
                    <MetricsPills
                        inquiry={inquiry}
                        inquiryWizardSubmission={inquiryWizardSubmission}
                        headline={headline}
                        stage={stage}
                        validityDays={validityDays}
                    />
                    <HeaderActions
                        inquiry={inquiry}
                        inquiryTasks={inquiryTasks}
                        submission={inquiryWizardSubmission}
                        onRefresh={onRefresh}
                        onSnackbar={onSnackbar}
                    />
                </Box>
            </Box>
            <DiscoveryNextAction inquiryId={inquiry.id} />
            <DealReadinessBar inquiry={inquiry} />
        </Box>
    );
}
