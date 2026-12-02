'use client';

import React from 'react';
import { Box, Typography, Tooltip } from '@mui/material';
import type { Inquiry } from '@/features/workflow/inquiries/types';
import { ContractStatus } from '@/features/finance/contracts/types';

interface DealReadinessBarProps {
    inquiry: Inquiry;
}

const STEPS: Array<{
    id: string;
    label: string;
    ready: (inquiry: Inquiry) => boolean;
}> = [
    {
        id: 'package',
        label: 'Package',
        ready: (inquiry) => Boolean(inquiry.selected_package_id || inquiry.source_package_id),
    },
    {
        id: 'estimate',
        label: 'Estimate',
        ready: (inquiry) => (inquiry.estimates?.length ?? 0) > 0,
    },
    {
        id: 'quote',
        label: 'Quote',
        ready: (inquiry) => (inquiry.quotes?.length ?? 0) > 0,
    },
    {
        id: 'proposal',
        label: 'Proposal',
        ready: (inquiry) => (inquiry.proposals ?? []).some((p) => ['Sent', 'Accepted'].includes(p.status)),
    },
    {
        id: 'accepted',
        label: 'Accepted',
        ready: (inquiry) => (inquiry.proposals ?? []).some((p) => p.status === 'Accepted'),
    },
    {
        id: 'contract',
        label: 'Contract',
        ready: (inquiry) => (inquiry.contracts ?? []).some((c) => c.status === ContractStatus.SIGNED),
    },
];

export default function DealReadinessBar({ inquiry }: DealReadinessBarProps) {
    return (
        <Box
            sx={{
                display: 'flex',
                flexWrap: { xs: 'nowrap', md: 'wrap' },
                gap: { xs: 0.5, md: 0.75 },
                px: { xs: 1.5, md: 2.5 },
                pb: { xs: 1, md: 1.5 },
                overflowX: { xs: 'auto', md: 'visible' },
                WebkitOverflowScrolling: 'touch',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
            }}
        >
            {STEPS.map((step) => {
                const ready = step.ready(inquiry);
                return (
                    <Tooltip key={step.id} title={ready ? `${step.label} complete` : `${step.label} still needed`}>
                        <Box
                            sx={{
                                px: 1,
                                py: 0.25,
                                borderRadius: 1,
                                border: ready
                                    ? '1px solid rgba(16, 185, 129, 0.35)'
                                    : '1px solid rgba(148, 163, 184, 0.18)',
                                bgcolor: ready ? 'rgba(16, 185, 129, 0.12)' : 'rgba(148, 163, 184, 0.06)',
                            }}
                        >
                            <Typography
                                sx={{
                                    fontSize: '0.62rem',
                                    fontWeight: 700,
                                    letterSpacing: '0.04em',
                                    textTransform: 'uppercase',
                                    color: ready ? '#6ee7b7' : '#94a3b8',
                                }}
                            >
                                {step.label}
                            </Typography>
                        </Box>
                    </Tooltip>
                );
            })}
        </Box>
    );
}
