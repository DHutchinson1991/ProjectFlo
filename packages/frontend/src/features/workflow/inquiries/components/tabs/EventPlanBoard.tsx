'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { inquiriesApi } from '../../api';
import { InquiryColumn } from '../event-details-card/InquiryColumn';

type PlanMoment = { id: number; name: string; description?: string | null; duration_seconds?: number | null };
type PlanActivity = {
    id: number;
    name: string;
    start_time?: string | null;
    end_time?: string | null;
    duration_minutes?: number | null;
    order_index?: number;
    section?: { name?: string | null } | null;
    moments?: PlanMoment[];
    subject_assignments?: Array<{ project_day_subject?: { name?: string | null; real_name?: string | null } | null }>;
    location_assignments?: Array<{ project_location_slot?: { name?: string | null } | null }>;
    crew_slot_assignments?: Array<{ project_crew_slot?: { label?: string | null; job_role?: { display_name?: string | null; name?: string | null } | null } | null }>;
    scene_schedules?: Array<{ project_film?: { id?: number; film?: { name?: string | null } | null } | null }>;
    coverage_slots?: string[] | null;
};

const CONTEXTS = ['Moments', 'People', 'Locations', 'Equipment', 'Crew', 'Films'] as const;
type ContextTab = typeof CONTEXTS[number];

function startMinutes(value?: string | null): number {
    const match = value?.match(/(\d{1,2}):(\d{2})/);
    if (!match) return 24 * 60;
    return Number(match[1]) * 60 + Number(match[2]);
}

function clock(value?: string | null): string {
    if (!value) return '';
    const match = value.match(/(\d{1,2}):(\d{2})/);
    if (!match) return value;
    const hour = Number(match[1]);
    const suffix = hour >= 12 ? 'PM' : 'AM';
    return `${hour % 12 || 12}:${match[2]} ${suffix}`;
}

function durationLabel(activity: PlanActivity): string {
    if (activity.duration_minutes) {
        const hours = Math.floor(activity.duration_minutes / 60);
        const minutes = activity.duration_minutes % 60;
        if (hours && minutes) return `${hours}h ${minutes}m`;
        if (hours) return `${hours}h`;
        return `${minutes}m`;
    }
    return '';
}

interface EventPlanBoardProps {
    inquiryId: number;
    dateIsExact: boolean;
    dateLabel: string;
    enabled: boolean;
}

export default function EventPlanBoard({ inquiryId, dateIsExact, dateLabel, enabled }: EventPlanBoardProps) {
    const activitiesQuery = useQuery({
        queryKey: ['workflow', 'inquiries', inquiryId, 'plan-activities'],
        queryFn: () => inquiriesApi.scheduleSnapshot.getActivities(inquiryId) as Promise<PlanActivity[]>,
        enabled,
    });
    const activities = useMemo(() => {
        const list = Array.isArray(activitiesQuery.data) ? activitiesQuery.data : [];
        return [...list].sort((left, right) => startMinutes(left.start_time) - startMinutes(right.start_time)
            || (left.order_index ?? 0) - (right.order_index ?? 0));
    }, [activitiesQuery.data]);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [context, setContext] = useState<ContextTab>('Moments');
    const [scope, setScope] = useState<'activity' | 'day'>('activity');
    const [inspected, setInspected] = useState<string | null>(null);

    useEffect(() => {
        if (selectedId == null && activities[0]) setSelectedId(activities[0].id);
    }, [activities, selectedId]);

    useEffect(() => {
        const hash = window.location.hash.replace(/^#/, '');
        if (hash === 'venues-section') setContext('Locations');
        if (hash === 'subjects-section') setContext('People');
    }, []);

    const selected = activities.find((activity) => activity.id === selectedId) ?? activities[0] ?? null;
    const visible = scope === 'day' || !selected ? activities : [selected];

    const groups = useMemo(() => {
        const map = new Map<string, PlanActivity[]>();
        for (const activity of activities) {
            const key = activity.section?.name?.trim() || 'Day';
            const list = map.get(key) ?? [];
            list.push(activity);
            map.set(key, list);
        }
        return [...map.entries()];
    }, [activities]);

    if (!enabled) {
        return (
            <Box sx={{ px: 2.5, py: 3, borderRadius: 2, border: '1px dashed rgba(148,163,184,0.24)' }}>
                <Typography sx={{ color: '#cbd5e1' }}>Choose a package in Booking → Package to build the event plan.</Typography>
            </Box>
        );
    }

    if (activitiesQuery.isLoading) {
        return <Typography sx={{ color: '#94a3b8' }}>Loading the event plan…</Typography>;
    }

    if (activitiesQuery.isError) {
        return <Typography sx={{ color: '#f59e0b' }}>The event plan could not be loaded. The production editor below can still open it.</Typography>;
    }

    if (activities.length === 0) {
        return <Typography sx={{ color: '#94a3b8' }}>No activities on this inquiry yet.</Typography>;
    }

    return (
        <Stack spacing={2}>
            <Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, mb: 1, flexWrap: 'wrap' }}>
                    <Box>
                        <Typography sx={{ color: '#f8fafc', fontWeight: 700 }}>Wedding day</Typography>
                        <Typography sx={{ color: dateIsExact ? '#94a3b8' : '#f59e0b', fontSize: '0.78rem' }}>
                            {dateIsExact
                                ? 'Confirmed date'
                                : `Date is ${dateLabel}. These times plan the flow of the day. They are not a confirmed wedding date, and availability is not checked against them.`}
                        </Typography>
                    </Box>
                </Box>
                <Box sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', pb: 0.5 }}>
                    {activities.map((activity) => {
                        const active = activity.id === selected?.id;
                        const width = Math.max(92, (activity.duration_minutes || 30) * 1.4);
                        return (
                            <Button
                                key={activity.id}
                                onClick={() => { setSelectedId(activity.id); setInspected(null); }}
                                sx={{
                                    flex: `0 0 ${width}px`,
                                    minHeight: 64,
                                    textTransform: 'none',
                                    alignItems: 'flex-start',
                                    flexDirection: 'column',
                                    borderRadius: 1.5,
                                    px: 1.25,
                                    py: 1,
                                    color: '#f8fafc',
                                    bgcolor: active ? 'rgba(59,130,246,0.16)' : 'rgba(15,18,28,0.72)',
                                    border: active ? '1px solid #3b82f6' : '1px solid rgba(148,163,184,0.16)',
                                }}
                            >
                                <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, lineHeight: 1.2 }}>{activity.name}</Typography>
                                <Typography sx={{ fontSize: '0.7rem', color: '#94a3b8', mt: 0.4 }}>
                                    {[clock(activity.start_time), durationLabel(activity)].filter(Boolean).join(' · ') || 'Time not set'}
                                </Typography>
                            </Button>
                        );
                    })}
                </Box>
            </Box>

            <Box sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', lg: '220px minmax(0, 1fr) 280px' },
                gap: 1.5,
                alignItems: 'start',
            }}>
                <Box sx={{ border: '1px solid rgba(148,163,184,0.14)', borderRadius: 2, p: 1.25, bgcolor: 'rgba(15,18,28,0.72)' }}>
                    {groups.map(([heading, items]) => (
                        <Box key={heading} sx={{ mb: 1.25 }}>
                            <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b', px: 0.75, mb: 0.5 }}>
                                {heading}
                            </Typography>
                            {items.map((activity) => (
                                <Button
                                    key={activity.id}
                                    fullWidth
                                    onClick={() => { setSelectedId(activity.id); setInspected(null); }}
                                    sx={{
                                        justifyContent: 'space-between',
                                        textTransform: 'none',
                                        color: activity.id === selected?.id ? '#f8fafc' : '#cbd5e1',
                                        bgcolor: activity.id === selected?.id ? 'rgba(59,130,246,0.14)' : 'transparent',
                                        borderRadius: 1,
                                        px: 1,
                                        py: 0.6,
                                    }}
                                >
                                    <span>{activity.name}</span>
                                    <Typography component="span" sx={{ color: '#64748b', fontSize: '0.72rem' }}>{durationLabel(activity)}</Typography>
                                </Button>
                            ))}
                        </Box>
                    ))}
                </Box>

                <Box sx={{ border: '1px solid rgba(148,163,184,0.14)', borderRadius: 2, p: 1.5, bgcolor: 'rgba(15,18,28,0.72)', minWidth: 0 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, mb: 1.25, flexWrap: 'wrap' }}>
                        <Typography sx={{ fontWeight: 700, color: '#f8fafc' }}>{scope === 'day' ? 'Whole day' : selected?.name}</Typography>
                        <Box>
                            <Button size="small" onClick={() => setScope('activity')} sx={{ textTransform: 'none', color: scope === 'activity' ? '#f8fafc' : '#94a3b8' }}>This activity</Button>
                            <Button size="small" onClick={() => setScope('day')} sx={{ textTransform: 'none', color: scope === 'day' ? '#f8fafc' : '#94a3b8' }}>Whole day</Button>
                        </Box>
                    </Box>
                    <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mb: 1.5 }} role="tablist" aria-label="Event context">
                        {CONTEXTS.map((item) => (
                            <Button
                                key={item}
                                role="tab"
                                aria-selected={context === item}
                                onClick={() => { setContext(item); setInspected(null); }}
                                sx={{
                                    textTransform: 'none',
                                    fontWeight: 700,
                                    fontSize: '0.8rem',
                                    color: context === item ? '#f8fafc' : '#94a3b8',
                                    borderBottom: context === item ? '2px solid #3b82f6' : '2px solid transparent',
                                    borderRadius: 0,
                                    minWidth: 0,
                                    px: 1,
                                }}
                            >
                                {item}
                            </Button>
                        ))}
                    </Box>
                    {context === 'Locations' && (
                        <Box id="venues-section" sx={{ mb: 1.5 }}>
                            <InquiryColumn inquiryId={inquiryId} showSnapshot={false} showPriorities={false} venueEditing />
                        </Box>
                    )}
                    <Stack spacing={0.5}>
                        {rowsFor(visible, context).map((row) => (
                            <Button
                                key={row.id}
                                href={row.href}
                                onClick={() => setInspected(row.id)}
                                sx={{
                                    justifyContent: 'flex-start',
                                    textTransform: 'none',
                                    color: '#e2e8f0',
                                    bgcolor: inspected === row.id ? 'rgba(59,130,246,0.12)' : 'transparent',
                                    borderRadius: 1,
                                }}
                            >
                                {row.label}
                            </Button>
                        ))}
                        {rowsFor(visible, context).length === 0 && context !== 'Locations' && (
                            <Typography sx={{ color: '#64748b', fontSize: '0.82rem' }}>Nothing assigned here yet.</Typography>
                        )}
                    </Stack>
                </Box>

                <Box sx={{ border: '1px solid rgba(148,163,184,0.14)', borderRadius: 2, p: 1.5, bgcolor: 'rgba(15,18,28,0.72)' }}>
                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b' }}>
                        {context}
                    </Typography>
                    <Typography sx={{ color: '#f8fafc', fontWeight: 700, mt: 0.75 }}>
                        {rowsFor(visible, context).find((row) => row.id === inspected)?.label
                            || selected?.name
                            || 'Nothing selected'}
                    </Typography>
                    <Typography sx={{ color: '#94a3b8', fontSize: '0.8rem', mt: 1 }}>
                        {rowsFor(visible, context).find((row) => row.id === inspected)?.detail
                            || 'Select an item to see its detail. Adding, reordering and coverage edits stay in the production editor below.'}
                    </Typography>
                </Box>
            </Box>
        </Stack>
    );
}

function rowsFor(activities: PlanActivity[], context: ContextTab): Array<{ id: string; label: string; detail: string; href?: string }> {
    if (context === 'Moments') {
        return activities.flatMap((activity) => (activity.moments ?? []).map((moment) => ({
            id: `moment-${moment.id}`,
            label: moment.name,
            detail: [activity.name, moment.description, moment.duration_seconds ? `${moment.duration_seconds}s` : ''].filter(Boolean).join(' · '),
        })));
    }
    if (context === 'People') {
        return activities.flatMap((activity) => (activity.subject_assignments ?? []).map((item, index) => {
            const subject = item.project_day_subject;
            const label = subject?.real_name || subject?.name || 'Person';
            return { id: `person-${activity.id}-${index}`, label, detail: activity.name };
        }));
    }
    if (context === 'Locations') {
        return activities.flatMap((activity) => (activity.location_assignments ?? []).map((item, index) => ({
            id: `location-${activity.id}-${index}`,
            label: item.project_location_slot?.name || 'Location',
            detail: activity.name,
        })));
    }
    if (context === 'Equipment') {
        return activities.flatMap((activity) => (activity.coverage_slots ?? []).map((slot, index) => ({
            id: `slot-${activity.id}-${index}`,
            label: slot,
            detail: `${activity.name}. Coverage is not allocated from this list.`,
        })));
    }
    if (context === 'Crew') {
        return activities.flatMap((activity) => (activity.crew_slot_assignments ?? []).map((item, index) => {
            const role = item.project_crew_slot?.job_role?.display_name || item.project_crew_slot?.job_role?.name || 'Role';
            const person = item.project_crew_slot?.label;
            return { id: `crew-${activity.id}-${index}`, label: person ? `${role} · ${person}` : role, detail: activity.name };
        }));
    }
    return activities.flatMap((activity) => (activity.scene_schedules ?? []).map((item, index) => {
        const filmId = item.project_film?.id;
        const name = item.project_film?.film?.name || 'Film';
        return {
            id: `film-${activity.id}-${index}`,
            label: name,
            detail: filmId ? `${activity.name}. Opens in Content Builder.` : activity.name,
            href: filmId ? `/instance-films/${filmId}` : undefined,
        };
    }));
}
