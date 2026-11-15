'use client';

import React from 'react';
import { Box, Button, Grid, Stack, Typography } from '@mui/material';
import { EstimatesCard, ProposalsCard, QuotesCard, ContractsCard } from '..';
import { InvoicesCard } from '@/features/finance/invoices/components/InvoicesCard';
import PaymentTermsCard from '@/features/finance/payment-schedules/components/PaymentTermsCard';
import PackageScopeCard from '../package-scope-card';
import { WorkflowCard } from '@/shared/ui/WorkflowCard';
import type { InquiryWizardSubmission } from '@/features/workflow/inquiry-wizard';
import type { InquiryTabProps } from './types';
import type { BookingStage, CommercialHeadline, CommercialStep, InquiryNextAction } from '../../lib/inquiry-workspace';
import { readWorkingQuote } from '../../lib/inquiry-workspace';
import { formatCurrency } from '@projectflo/shared';

const STEPS: Array<{ id: CommercialStep; label: string }> = [
    { id: 'package', label: 'Package' },
    { id: 'quote', label: 'Quote' },
    { id: 'proposal', label: 'Proposal' },
    { id: 'agreement', label: 'Agreement' },
];

interface CommercialWorkspaceProps extends InquiryTabProps {
    step: CommercialStep;
    onStep: (step: CommercialStep) => void;
    onOpenEventPlan: () => void;
    currentPhase: string;
    phaseColor: (id: string) => string | undefined;
    submission: InquiryWizardSubmission | null;
    headline: CommercialHeadline;
    stage: BookingStage;
    nextAction: InquiryNextAction;
}

export default function CommercialWorkspace({
    inquiry,
    onRefresh,
    step,
    onStep,
    onOpenEventPlan,
    currentPhase,
    phaseColor,
    submission,
    headline,
    stage,
    nextAction,
}: CommercialWorkspaceProps) {
    const working = readWorkingQuote(inquiry.quotes);
    const price = headline.amount != null
        ? formatCurrency(headline.amount, headline.currency)
        : headline.detail;
    const packageName = inquiry.selected_package?.name
        || inquiry.package_contents_snapshot?.package_name
        || 'No package yet';

    return (
        <Grid container spacing={2.5}>
            <Grid item xs={12} lg={8}>
            <Stack direction="row" spacing={0.5} sx={{ mb: 2 }} role="tablist" aria-label="Booking">
                {STEPS.map((item) => {
                    const selected = item.id === step;
                    return (
                        <Button
                            key={item.id}
                            role="tab"
                            aria-selected={selected}
                            onClick={() => onStep(item.id)}
                            sx={{
                                textTransform: 'none',
                                fontWeight: 700,
                                color: selected ? '#f8fafc' : '#94a3b8',
                                borderBottom: selected ? '2px solid #3b82f6' : '2px solid transparent',
                                borderRadius: 0,
                                px: 1.5,
                            }}
                        >
                            {item.label}
                        </Button>
                    );
                })}
            </Stack>

            {step === 'package' && (
                <Stack spacing={2.5}>
                    <div id="package-scope-section">
                        <PackageScopeCard
                            inquiry={inquiry}
                            onRefresh={onRefresh}
                            isActive={currentPhase === 'inquiry-wizard'}
                            activeColor={phaseColor('inquiry-wizard')}
                            submission={submission}
                            WorkflowCard={WorkflowCard}
                            onPackageDetailsClick={onOpenEventPlan}
                        />
                    </div>
                    <div id="estimates-section">
                        <EstimatesCard
                            inquiry={inquiry}
                            onRefresh={onRefresh}
                            isActive={currentPhase === 'estimates'}
                            activeColor={phaseColor('estimates')}
                        />
                    </div>
                    <Typography sx={{ color: '#94a3b8', fontSize: '0.82rem', px: 0.5 }}>
                        The estimate is the customer price before a quote exists. Crew rates, equipment prices and task forecasts are internal cost, and they stay off this price.
                    </Typography>
                </Stack>
            )}

            {step === 'quote' && (
                <Stack spacing={2.5}>
                    <Typography sx={{ color: '#cbd5e1', fontSize: '0.88rem' }}>
                        {working
                            ? `Working quote: ${working.title || working.quote_number || 'Quote'} in ${working.currency || 'its own currency'}. Other drafts stay in the list and do not change these payment terms.`
                            : 'No working quote yet. Payment terms below follow the primary estimate until you mark a quote as the working price.'}
                    </Typography>
                    <div id="quotes-section">
                        <QuotesCard
                            inquiry={inquiry}
                            onRefresh={onRefresh}
                            isActive={currentPhase === 'quotes'}
                            activeColor={phaseColor('quotes')}
                        />
                    </div>
                    <div id="payment-terms-section">
                        <PaymentTermsCard
                            inquiry={inquiry}
                            onRefresh={onRefresh}
                            isActive={currentPhase === 'quotes'}
                            activeColor={phaseColor('quotes')}
                        />
                    </div>
                </Stack>
            )}

            {step === 'proposal' && (
                <div id="proposals-section">
                    <ProposalsCard
                        inquiry={inquiry}
                        onRefresh={onRefresh}
                        isActive={currentPhase === 'proposals'}
                        activeColor={phaseColor('proposals')}
                    />
                </div>
            )}

            {step === 'agreement' && (
                <Stack spacing={2.5}>
                    {inquiry.project_id && (
                        <Button href={`/projects/${inquiry.project_id}`} variant="contained" sx={{ alignSelf: 'flex-start', textTransform: 'none' }}>
                            Open project
                        </Button>
                    )}
                    <div id="contracts-section">
                        <ContractsCard
                            inquiry={inquiry}
                            onRefresh={onRefresh}
                            isActive={currentPhase === 'contracts'}
                            activeColor={phaseColor('contracts')}
                        />
                    </div>
                    <div id="invoices-section">
                        <InvoicesCard inquiry={inquiry} onRefresh={onRefresh} />
                    </div>
                </Stack>
            )}
            </Grid>
            <Grid item xs={12} lg={4}>
                <Box sx={{
                    borderRadius: 2,
                    border: '1px solid rgba(148,163,184,0.14)',
                    bgcolor: 'rgba(15,18,28,0.72)',
                    p: 2,
                    position: { lg: 'sticky' },
                    top: { lg: 16 },
                }}>
                    <Typography sx={{ fontWeight: 700, color: '#f8fafc', mb: 1.5 }}>This booking</Typography>
                    <SummaryLine label="Package" value={packageName} />
                    <SummaryLine label={headline.label} value={price} />
                    <SummaryLine label="Stage" value={stage.label} />
                    <Typography sx={{ color: '#94a3b8', fontSize: '0.8rem', mt: 1.25 }}>
                        {nextAction.tab === 'booking' ? nextAction.title : stage.detail}
                    </Typography>
                </Box>
            </Grid>
        </Grid>
    );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
    return (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.55 }}>
            <Typography sx={{ color: '#94a3b8', fontSize: '0.8rem' }}>{label}</Typography>
            <Typography sx={{ color: '#f8fafc', fontSize: '0.84rem', fontWeight: 700, textAlign: 'right' }}>{value}</Typography>
        </Box>
    );
}
