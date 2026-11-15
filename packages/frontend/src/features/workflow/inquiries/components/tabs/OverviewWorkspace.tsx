'use client';

import React from 'react';
import { Box, Button, Grid, Stack, Typography } from '@mui/material';
import { ArrowForward } from '@mui/icons-material';
import { WorkflowCard } from '@/shared/ui/WorkflowCard';
import { formatCurrency } from '@projectflo/shared';
import { useQuery } from '@tanstack/react-query';
import { inquiriesApi } from '../../api';
import { EventDetailsCard } from '..';
import type { InquiryTabWithContextProps } from './types';
import type { CommercialStep, InquiryNextAction, CommercialHeadline, BookingStage } from '../../lib/inquiry-workspace';

interface OverviewWorkspaceProps extends InquiryTabWithContextProps {
    nextAction: InquiryNextAction;
    headline: CommercialHeadline;
    stage: BookingStage;
    onOpen: (tab: InquiryNextAction['tab'], step?: CommercialStep) => void;
    dateIsExact: boolean;
    gaps: Array<{ label: string; tab: InquiryNextAction['tab']; step?: CommercialStep }>;
}

export default function OverviewWorkspace({
    inquiry,
    onRefresh,
    submission,
    currentPhase,
    phaseColor,
    nextAction,
    headline,
    stage,
    onOpen,
    dateIsExact,
    gaps,
}: OverviewWorkspaceProps) {
    const summary = useQuery({
        queryKey: ['workflow', 'inquiries', inquiry.id, 'schedule-snapshot'],
        queryFn: () => inquiriesApi.scheduleSnapshot.getSummary(inquiry.id),
        enabled: Boolean(inquiry.selected_package_id),
    });
    const eventDayCount = summary.data?.counts?.event_days ?? summary.data?.event_day_count ?? null;
    const activityCount = summary.data?.counts?.activities ?? summary.data?.activity_count ?? null;
    const filmCount = summary.data?.counts?.films ?? summary.data?.film_count ?? null;
    const packageName = inquiry.selected_package?.name
        || inquiry.package_contents_snapshot?.package_name
        || null;
    const price = headline.amount != null
        ? formatCurrency(headline.amount, headline.currency)
        : headline.detail;

    return (
        <Grid container spacing={2.5}>
            <Grid item xs={12} lg={8}>
                <Stack spacing={2.5}>
                    <Box
                        sx={{
                            px: 2.5,
                            py: 2,
                            borderRadius: 3,
                            border: '1px solid rgba(59,130,246,0.28)',
                            bgcolor: 'rgba(59,130,246,0.08)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 2,
                        }}
                    >
                        <Box>
                            <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#93c5fd' }}>
                                Next
                            </Typography>
                            <Typography sx={{ color: '#f8fafc', fontWeight: 700, fontSize: '1.15rem', mt: 0.25 }}>
                                {nextAction.title}
                            </Typography>
                            <Typography sx={{ color: '#cbd5e1', fontSize: '0.85rem', mt: 0.5, maxWidth: 520 }}>
                                {nextAction.detail}
                            </Typography>
                        </Box>
                        {nextAction.href ? (
                            <Button href={nextAction.href} variant="contained" endIcon={<ArrowForward />} sx={{ textTransform: 'none', flexShrink: 0 }}>
                                Open project
                            </Button>
                        ) : (
                            <Button
                                variant="contained"
                                endIcon={<ArrowForward />}
                                onClick={() => {
                                    if (nextAction.tab === 'overview') {
                                        document.getElementById('event-date-control')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                        document.getElementById('event-date-control')?.click();
                                        return;
                                    }
                                    onOpen(nextAction.tab, nextAction.step);
                                }}
                                sx={{ textTransform: 'none', flexShrink: 0 }}
                            >
                                {nextAction.tab === 'overview' ? 'Set the date' : 'Open'}
                            </Button>
                        )}
                    </Box>

                    {gaps.length > 0 && (
                        <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                            {gaps.slice(0, 4).map((gap) => (
                                <Button
                                    key={gap.label}
                                    size="small"
                                    onClick={() => onOpen(gap.tab, gap.step)}
                                    sx={{ textTransform: 'none', color: '#cbd5e1', borderColor: 'rgba(148,163,184,0.24)' }}
                                    variant="outlined"
                                >
                                    {gap.label}
                                </Button>
                            ))}
                        </Box>
                    )}

                    <EventDetailsCard
                        inquiry={inquiry}
                        onRefresh={onRefresh}
                        isActive={currentPhase === 'inquiry-wizard'}
                        activeColor={phaseColor('inquiry-wizard')}
                        submission={submission}
                        WorkflowCard={WorkflowCard}
                        onOpenVenues={() => onOpen('event-plan')}
                    />
                </Stack>
            </Grid>

            <Grid item xs={12} lg={4}>
                <Stack spacing={2.5}>
                    <SummaryCard
                        title="Package"
                        action="Open package"
                        onAction={() => onOpen('booking', 'package')}
                    >
                        <Fact label="Package" value={packageName || 'Not selected'} />
                        <Fact label={headline.label} value={price} />
                        <Fact label="Event plan" value={
                            eventDayCount == null
                                ? 'Not built'
                                : `${eventDayCount} day${eventDayCount === 1 ? '' : 's'} · ${activityCount ?? 0} activities`
                        } />
                        {inquiry.project_id && eventDayCount != null && (
                            <Typography sx={{ color: '#94a3b8', fontSize: '0.75rem', mt: 0.75 }}>
                                Counted from the booked project.
                            </Typography>
                        )}
                        <Fact label="Films" value={filmCount == null ? 'None yet' : String(filmCount)} />
                        {!dateIsExact && (
                            <Typography sx={{ color: '#94a3b8', fontSize: '0.78rem', mt: 1 }}>
                                Date not confirmed. Availability is not checked against a wedding day.
                            </Typography>
                        )}
                    </SummaryCard>

                    <SummaryCard
                        title="Booking"
                        action="Open booking"
                        onAction={() => onOpen('booking', nextAction.step ?? 'package')}
                    >
                        <Typography sx={{ color: '#cbd5e1', fontSize: '0.88rem' }}>
                            {nextAction.tab === 'booking' ? nextAction.title : stage.detail}
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
                            <StepLink label="Package" onClick={() => onOpen('booking', 'package')} />
                            <StepLink label="Quote" onClick={() => onOpen('booking', 'quote')} />
                            <StepLink label="Proposal" onClick={() => onOpen('booking', 'proposal')} />
                            <StepLink label="Agreement" onClick={() => onOpen('booking', 'agreement')} />
                        </Box>
                    </SummaryCard>
                </Stack>
            </Grid>
        </Grid>
    );
}

function SummaryCard({
    title,
    action,
    onAction,
    children,
}: {
    title: string;
    action: string;
    onAction: () => void;
    children: React.ReactNode;
}) {
    return (
        <Box sx={{
            borderRadius: 3,
            border: '1px solid rgba(148,163,184,0.14)',
            bgcolor: 'rgba(15,18,28,0.72)',
            p: 2.25,
        }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                <Typography sx={{ fontWeight: 700, color: '#f1f5f9' }}>{title}</Typography>
                <Button size="small" onClick={onAction} sx={{ textTransform: 'none' }}>{action}</Button>
            </Box>
            {children}
        </Box>
    );
}

function Fact({ label, value }: { label: string; value: string }) {
    return (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.6 }}>
            <Typography sx={{ color: '#94a3b8', fontSize: '0.8rem' }}>{label}</Typography>
            <Typography sx={{ color: '#f8fafc', fontSize: '0.85rem', fontWeight: 700, textAlign: 'right' }}>{value}</Typography>
        </Box>
    );
}

function StepLink({ label, onClick }: { label: string; onClick: () => void }) {
    return (
        <Button size="small" variant="outlined" onClick={onClick} sx={{ textTransform: 'none', borderColor: 'rgba(148,163,184,0.24)', color: '#e2e8f0' }}>
            {label}
        </Button>
    );
}
