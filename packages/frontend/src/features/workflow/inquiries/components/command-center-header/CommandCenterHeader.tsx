'use client';

import React, { useState } from 'react';
import { Box, Button, Collapse, Typography } from '@mui/material';
import { ExpandLess, ExpandMore } from '@mui/icons-material';
import { formatCurrency } from '@projectflo/shared';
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
    const [mobileMetaOpen, setMobileMetaOpen] = useState(false);

    const quoteLabel = headline.amount != null
        ? formatCurrency(headline.amount, headline.currency)
        : null;
    const compactSummary = [stage.label, quoteLabel].filter(Boolean).join(' · ');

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
                mb: { xs: 1, md: 2 },
                borderRadius: { xs: 0, md: 3 },
                bgcolor: 'rgba(15, 18, 28, 0.92)',
                borderTop: { xs: 'none', md: '1px solid rgba(148, 163, 184, 0.14)' },
                borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
                borderLeft: { xs: 'none', md: '1px solid rgba(148, 163, 184, 0.14)' },
                borderRight: { xs: 'none', md: '1px solid rgba(148, 163, 184, 0.14)' },
                overflow: 'hidden',
            }}
        >
            {/* ===== Identity + primary CTA ===== */}
            <Box
                sx={{
                    display: 'flex',
                    alignItems: { xs: 'flex-start', md: 'center' },
                    flexWrap: 'wrap',
                    gap: { xs: 0.75, md: 2 },
                    px: { xs: 1.25, md: 2.5 },
                    pt: { xs: 0.75, md: 2 },
                    pb: { xs: 0.65, md: 2 },
                }}
            >
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 0.75,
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
                            pt: 0.1,
                        }}
                    >
                        <HeaderActions
                            inquiry={inquiry}
                            inquiryTasks={inquiryTasks}
                            submission={inquiryWizardSubmission}
                            onRefresh={onRefresh}
                            onSnackbar={onSnackbar}
                            mobilePrimaryOnly
                        />
                    </Box>
                </Box>

                {/* Desktop: full metric grid + actions */}
                <Box
                    sx={{
                        display: { xs: 'none', md: 'flex' },
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 1.5,
                        ml: 'auto',
                        width: 'auto',
                    }}
                >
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

            {/* ===== Mobile: one-line commercial summary, expandable ===== */}
            <Box
                sx={{
                    display: { xs: 'block', md: 'none' },
                    px: 1.25,
                    pb: mobileMetaOpen ? 0 : 0.65,
                }}
            >
                <Button
                    size="small"
                    onClick={() => setMobileMetaOpen((open) => !open)}
                    endIcon={mobileMetaOpen ? <ExpandLess sx={{ fontSize: 16 }} /> : <ExpandMore sx={{ fontSize: 16 }} />}
                    sx={{
                        textTransform: 'none',
                        color: '#94a3b8',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        px: 0.5,
                        py: 0.15,
                        minHeight: 0,
                        justifyContent: 'flex-start',
                        maxWidth: '100%',
                        '& .MuiButton-endIcon': { ml: 0.5 },
                    }}
                >
                    <Typography
                        component="span"
                        sx={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            color: '#cbd5e1',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {compactSummary || 'Details'}
                    </Typography>
                </Button>
                <Collapse in={mobileMetaOpen} timeout="auto" unmountOnExit>
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            flexWrap: 'nowrap',
                            gap: 0.75,
                            overflowX: 'auto',
                            py: 0.75,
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
                </Collapse>
            </Box>

            <DiscoveryNextAction inquiryId={inquiry.id} />
            {/* Pipeline pills: desktop only — too tall for phone above the fold */}
            <Box sx={{ display: { xs: 'none', md: 'block' } }}>
                <DealReadinessBar inquiry={inquiry} />
            </Box>
        </Box>
    );
}
