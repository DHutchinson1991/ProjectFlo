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
                // Cancel studio layout phone inset so the header sits flush under the AppBar.
                mx: { xs: -1.5, md: 0 },
                mt: { xs: -1.5, md: 0 },
                width: { xs: 'calc(100% + 24px)', md: 'auto' },
                display: 'flex',
                flexDirection: 'column',
                gap: 0,
                mb: { xs: 1.25, md: 2 },
                borderRadius: { xs: 0, md: 3 },
                bgcolor: 'rgba(15, 18, 28, 0.92)',
                borderTop: { xs: 'none', md: '1px solid rgba(148, 163, 184, 0.14)' },
                borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
                borderLeft: { xs: 'none', md: '1px solid rgba(148, 163, 184, 0.14)' },
                borderRight: { xs: 'none', md: '1px solid rgba(148, 163, 184, 0.14)' },
                overflow: 'hidden',
            }}
        >
            {/* ===== TOP ROW: Identity + Contact + Metrics + Actions ===== */}
            <Box
                sx={{
                    display: 'flex',
                    alignItems: { xs: 'flex-start', md: 'center' },
                    flexWrap: 'wrap',
                    gap: { xs: 0.85, md: 2 },
                    px: { xs: 1.5, md: 2.5 },
                    pt: { xs: 1, md: 2 },
                    pb: { xs: 0.85, md: 2 },
                }}
            >
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 1,
                        width: { xs: '100%', md: 'auto' },
                        flex: { md: '1 1 280px' },
                        minWidth: 0,
                    }}
                >
                    <ContactInfo
                        inquiry={inquiry}
                        conversionData={conversionData}
                        onRefresh={onRefresh}
                        onSnackbar={onSnackbar}
                    />
                    <Box
                        sx={{
                            display: { xs: 'flex', md: 'none' },
                            flexDirection: 'column',
                            gap: 0.5,
                            flexShrink: 0,
                            pt: 0.15,
                        }}
                    >
                        <HeaderActions
                            inquiry={inquiry}
                            inquiryTasks={inquiryTasks}
                            submission={inquiryWizardSubmission}
                            onRefresh={onRefresh}
                            onSnackbar={onSnackbar}
                        />
                    </Box>
                </Box>

                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: { xs: 0.75, md: 1.5 },
                        ml: { xs: 0, md: 'auto' },
                        width: { xs: '100%', md: 'auto' },
                    }}
                >
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            flexWrap: { xs: 'nowrap', md: 'wrap' },
                            gap: { xs: 0.75, md: 1.5 },
                            overflowX: { xs: 'auto', md: 'visible' },
                            width: { xs: '100%', md: 'auto' },
                            pb: { xs: 0.25, md: 0 },
                            WebkitOverflowScrolling: 'touch',
                            scrollbarWidth: 'none',
                            '&::-webkit-scrollbar': { display: 'none' },
                        }}
                    >
                        <MetricsPills
                            inquiry={inquiry}
                            inquiryWizardSubmission={inquiryWizardSubmission}
                            headline={headline}
                            stage={stage}
                            validityDays={validityDays}
                        />
                    </Box>
                    <Box
                        sx={{
                            display: { xs: 'none', md: 'flex' },
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 0.75,
                            ml: 'auto',
                        }}
                    >
                        <HeaderActions
                            inquiry={inquiry}
                            inquiryTasks={inquiryTasks}
                            submission={inquiryWizardSubmission}
                            onRefresh={onRefresh}
                            onSnackbar={onSnackbar}
                        />
                    </Box>
                </Box>
            </Box>
            <DiscoveryNextAction inquiryId={inquiry.id} />
            <DealReadinessBar inquiry={inquiry} />
        </Box>
    );
}
