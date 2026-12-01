'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import type { Project } from '../../types/project.types';
import {
    inquiryWizardSubmissionsApi,
    DiscoveryStoryCard,
    DiscoverySalesCard,
    DiscoveryTranscriptCard,
} from '@/features/workflow/inquiry-wizard';
import type { InquiryWizardSubmission } from '@/features/workflow/inquiry-wizard';
import { inquiriesApi } from '@/features/workflow/inquiries';
import type { Inquiry } from '@/features/workflow/inquiries/types';
import { ConversationNotesPanel } from '../shared/ConversationNotesPanel';

interface ProjectDiscoveryTabProps {
    project: Project;
}

const SKIP_INTAKE_KEYS = new Set([
    'recording_consent',
    'opening_notes',
    'closing_notes',
    'payment_terms_confirmed',
]);

function asSubmission(value: unknown): InquiryWizardSubmission | null {
    return value && typeof value === 'object' && 'id' in value
        ? (value as InquiryWizardSubmission)
        : null;
}

function formatKey(key: string): string {
    return key.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatValue(value: unknown): string {
    if (value == null || value === '') return '';
    if (Array.isArray(value)) return value.map(String).filter(Boolean).join(', ');
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value).trim();
}

function titleCase(value: string | null | undefined): string {
    if (!value) return '—';
    return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatDate(value: string | Date | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-US', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
    });
}

/**
 * Read-only view of the discovery data from the source inquiry.
 * Uses the DISCOVERY_CALL wizard when present; otherwise shows intake
 * answers and the inquiry brief captured during qualify.
 */
export function ProjectDiscoveryTab({ project }: ProjectDiscoveryTabProps) {
    const [submission, setSubmission] = useState<InquiryWizardSubmission | null>(null);
    const [intake, setIntake] = useState<InquiryWizardSubmission | null>(null);
    const [inquiry, setInquiry] = useState<Inquiry | null>(null);
    const [discoveryCall, setDiscoveryCall] = useState<{
        title: string;
        start_time: string;
        meeting_type: string | null;
        location: string | null;
        meeting_url: string | null;
    } | null>(null);
    const [loading, setLoading] = useState(true);

    const fetchDiscovery = useCallback(async () => {
        if (!project.inquiry_id) {
            setLoading(false);
            return;
        }
        const inquiryId = project.inquiry_id;
        try {
            const [discoveryResult, intakeResult, inquiryResult, callResult] = await Promise.allSettled([
                inquiryWizardSubmissionsApi.getSingleByInquiryId(inquiryId, 'DISCOVERY_CALL'),
                inquiryWizardSubmissionsApi.getSingleByInquiryId(inquiryId, 'INTAKE'),
                inquiriesApi.getById(inquiryId),
                inquiriesApi.getDiscoveryCall(inquiryId),
            ]);
            setSubmission(discoveryResult.status === 'fulfilled' ? asSubmission(discoveryResult.value) : null);
            setIntake(intakeResult.status === 'fulfilled' ? asSubmission(intakeResult.value) : null);
            setInquiry(inquiryResult.status === 'fulfilled' ? inquiryResult.value : null);
            setDiscoveryCall(callResult.status === 'fulfilled' ? callResult.value : null);
        } finally {
            setLoading(false);
        }
    }, [project.inquiry_id]);

    useEffect(() => {
        fetchDiscovery();
    }, [fetchDiscovery]);

    if (loading) {
        return (
            <Box sx={{ py: 4, textAlign: 'center' }}>
                <Typography sx={{ color: '#64748b' }}>Loading discovery data...</Typography>
            </Box>
        );
    }

    if (submission) {
        const conversationNotes = project.notes?.trim() || '';
        return (
            <Box
                sx={{
                    display: 'flex',
                    flexDirection: { xs: 'column', md: 'row' },
                    gap: 2,
                    alignItems: 'stretch',
                    width: '100%',
                }}
            >
                <Box sx={{ flex: { xs: '1 1 auto', md: '0 0 34%' }, minWidth: 0, width: { xs: '100%', md: 'auto' } }}>
                    <Stack spacing={2}>
                        <Box
                            sx={{
                                p: 1.5,
                                borderRadius: 2,
                                backgroundColor: 'rgba(59, 130, 246, 0.05)',
                                border: '1px solid rgba(59, 130, 246, 0.1)',
                            }}
                        >
                            <Typography sx={{ color: '#3b82f6', fontSize: '0.75rem', fontWeight: 600 }}>
                                Read-only — Discovery data from inquiry #{project.inquiry_id}
                            </Typography>
                        </Box>
                        {conversationNotes ? (
                            <Box
                                sx={{
                                    p: 2,
                                    borderRadius: 2,
                                    backgroundColor: 'rgba(30, 41, 59, 0.4)',
                                    border: '1px solid rgba(148, 163, 184, 0.12)',
                                }}
                            >
                                <ConversationNotesPanel notes={conversationNotes} />
                            </Box>
                        ) : null}
                        <DiscoveryTranscriptCard
                            submission={submission}
                            onRefreshSubmission={fetchDiscovery}
                        />
                    </Stack>
                </Box>
                <Box sx={{ flex: { xs: '1 1 auto', md: '1 1 33%' }, minWidth: 0, width: { xs: '100%', md: 'auto' } }}>
                    <DiscoveryStoryCard submission={submission} />
                </Box>
                <Box sx={{ flex: { xs: '1 1 auto', md: '1 1 33%' }, minWidth: 0, width: { xs: '100%', md: 'auto' } }}>
                    <DiscoverySalesCard submission={submission} />
                </Box>
            </Box>
        );
    }

    return (
        <DiscoveryBrief
            project={project}
            inquiry={inquiry}
            intake={intake}
            discoveryCall={discoveryCall}
        />
    );
}

function DiscoveryBrief({
    project,
    inquiry,
    intake,
    discoveryCall,
}: {
    project: Project;
    inquiry: Inquiry | null;
    intake: InquiryWizardSubmission | null;
    discoveryCall: {
        title: string;
        start_time: string;
        meeting_type: string | null;
        location: string | null;
        meeting_url: string | null;
    } | null;
}) {
    const contact = project.contact ?? project.client?.contact;
    const eventType = project.event_type?.name
        ?? titleCase(project.event_category)
        ?? inquiry?.event_type
        ?? '—';
    const notes = project.notes || inquiry?.notes || formatValue(intake?.responses?.notes) || null;
    const venue =
        inquiry?.venue_details
        || inquiry?.venue_address
        || formatValue(intake?.responses?.venue_name)
        || formatValue(intake?.responses?.venue_details)
        || formatValue(intake?.responses?.venue_address)
        || null;
    const promptByKey = new Map(
        (intake?.template?.questions ?? []).map((question) => [
            question.field_key || `q-${question.order_index}`,
            question.prompt,
        ]),
    );
    const intakeRows = Object.entries(intake?.responses ?? {}).flatMap(([key, value]) => {
        if (SKIP_INTAKE_KEYS.has(key)) return [];
        const display = formatValue(value);
        if (!display) return [];
        return [{ key, label: promptByKey.get(key) || formatKey(key), value: display }];
    });

    return (
        <Box
            sx={{
                display: 'flex',
                flexDirection: { xs: 'column', md: 'row' },
                gap: 2,
                alignItems: 'stretch',
                width: '100%',
            }}
        >
            <Box sx={{ flex: { xs: '1 1 auto', md: '1 1 50%' }, minWidth: 0, width: { xs: '100%', md: 'auto' } }}>
                <Stack spacing={2}>
                    <Panel title="Inquiry brief" subtitle={project.inquiry_id ? `From inquiry #${project.inquiry_id}` : undefined}>
                        <InfoRow label="Client" value={[contact?.first_name, contact?.last_name].filter(Boolean).join(' ') || '—'} />
                        <InfoRow label="Event Type" value={eventType} />
                        <InfoRow label="Event Date" value={formatDate(project.wedding_date || inquiry?.event_date)} />
                        <InfoRow label="Guest Count" value={project.guest_count || '—'} />
                        <InfoRow label="Package" value={project.source_package?.name || inquiry?.selected_package?.name || '—'} />
                        {venue ? <InfoRow label="Venue" value={venue} /> : null}
                    </Panel>
                    {discoveryCall ? (
                        <Panel title="Discovery call">
                            <InfoRow label="Title" value={discoveryCall.title} />
                            <InfoRow label="When" value={formatDate(discoveryCall.start_time)} />
                            <InfoRow label="Type" value={discoveryCall.meeting_type?.replace(/_/g, ' ') || '—'} />
                            {discoveryCall.location ? <InfoRow label="Location" value={discoveryCall.location} /> : null}
                        </Panel>
                    ) : null}
                    {notes ? (
                        <Panel title="Conversation notes">
                            <ConversationNotesPanel notes={notes} title="" dense />
                        </Panel>
                    ) : null}
                </Stack>
            </Box>
            <Box sx={{ flex: { xs: '1 1 auto', md: '1 1 50%' }, minWidth: 0, width: { xs: '100%', md: 'auto' } }}>
                <Panel
                    title="Intake answers"
                    subtitle={intakeRows.length ? undefined : 'No discovery-call questionnaire was submitted. Showing public intake when available.'}
                >
                    {intakeRows.length > 0 ? (
                        <Stack spacing={1.25}>
                            {intakeRows.map((row) => (
                                <Box key={row.key}>
                                    <Typography sx={{ color: '#64748b', fontSize: '0.72rem', fontWeight: 600, mb: 0.25 }}>
                                        {row.label}
                                    </Typography>
                                    <Typography sx={{ color: '#e2e8f0', fontSize: '0.85rem' }}>{row.value}</Typography>
                                </Box>
                            ))}
                        </Stack>
                    ) : (
                        <Typography sx={{ color: '#64748b', fontSize: '0.85rem' }}>
                            No intake answers are on this inquiry.
                        </Typography>
                    )}
                </Panel>
            </Box>
        </Box>
    );
}

function Panel({
    title,
    subtitle,
    children,
}: {
    title: string;
    subtitle?: string;
    children: React.ReactNode;
}) {
    return (
        <Box
            sx={{
                p: 2.5,
                borderRadius: 2,
                backgroundColor: 'rgba(30, 41, 59, 0.4)',
                border: '1px solid rgba(148, 163, 184, 0.12)',
            }}
        >
            <Typography sx={{ color: '#f1f5f9', fontSize: '0.9rem', fontWeight: 700, mb: subtitle ? 0.5 : 1.5 }}>
                {title}
            </Typography>
            {subtitle ? (
                <Typography sx={{ color: '#64748b', fontSize: '0.75rem', mb: 1.5 }}>{subtitle}</Typography>
            ) : null}
            {children}
        </Box>
    );
}

function InfoRow({ label, value }: { label: string; value: string }) {
    return (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.75 }}>
            <Typography sx={{ color: '#64748b', fontSize: '0.85rem' }}>{label}</Typography>
            <Typography sx={{ color: '#e2e8f0', fontSize: '0.85rem', fontWeight: 500, textAlign: 'right' }}>{value}</Typography>
        </Box>
    );
}
