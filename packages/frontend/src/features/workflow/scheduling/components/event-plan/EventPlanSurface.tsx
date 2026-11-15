'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Button, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { linkPresentationLabel, presentMomentLink } from '@projectflo/shared';
import { useBrand } from '@/features/platform/brand';
import { instanceFilmsApi } from '@/features/content/films/api/instance-films.api';
import { apiClient } from '@/shared/api/client';
import { crewSlotsApi, scheduleApi } from '@/features/workflow/scheduling/api';
import { useInstanceScheduleData } from '@/features/workflow/scheduling/hooks/instance/useInstanceScheduleData';
import {
    ScheduleApiProvider,
    createInquiryScheduleApi,
    createPackageScheduleApi,
    createProjectScheduleApi,
    useScheduleApi,
} from '../shared/ScheduleApiContext';
import {
    buildPlanDays,
    contextItems,
    coverageSummary,
    dateStatusCopy,
    durationLabel,
    formatClock,
    gearLabel,
    momentCoverage,
    packTimelineLanes,
    peopleSummary,
    planDayKey,
    productionReadiness,
    type MomentReadiness,
    railRows,
    timelineBounds,
    treatmentLabel,
    type PlanActivity,
    type PlanContext,
    type PlanCrewMember,
    type PlanDateStatus,
    type PlanDay,
    type PlanItem,
    type PlanMoment,
    type PlanPerson,
    type PlanPlace,
    type PlanScope,
} from './event-plan-model';
import { planFieldSx, planFocusSx, planPanelSx } from './plan-style';

export type EventPlanOwner =
    | { type: 'inquiry' | 'project'; id: number }
    | { type: 'package'; id: number; brandId: number };

interface EventPlanSurfaceProps {
    owner: EventPlanOwner;
    /** Catalogue package whose day kit should be offered. Booked projects use their frozen snapshot instead. */
    packageId?: number | null;
    dateStatus: PlanDateStatus;
    dateDetail?: string | null;
    readOnly?: boolean;
    locationExtra?: React.ReactNode;
    onOpenTools?: () => void;
    toolsLabel?: string;
    onChanged?: () => void;
}

const CONTEXTS: Array<{ id: PlanContext; label: string }> = [
    { id: 'moments', label: 'Moments' },
    { id: 'people', label: 'People' },
    { id: 'locations', label: 'Locations' },
    { id: 'equipment', label: 'Equipment' },
    { id: 'crew', label: 'Crew' },
    { id: 'films', label: 'Films' },
];

export default function EventPlanSurface(props: EventPlanSurfaceProps) {
    const { currentBrand } = useBrand();
    const adapter = useMemo(() => {
        const owner = props.owner;
        if (owner.type === 'package') return createPackageScheduleApi(owner.id, owner.brandId || currentBrand?.id || 0);
        if (owner.type === 'project') return createProjectScheduleApi(owner.id);
        return createInquiryScheduleApi(owner.id);
    }, [currentBrand?.id, props.owner]);

    return (
        <ScheduleApiProvider scheduleApi={adapter}>
            <PlanWorkspace {...props} brandId={currentBrand?.id ?? null} />
        </ScheduleApiProvider>
    );
}

function PlanWorkspace({
    owner,
    packageId = null,
    dateStatus,
    dateDetail,
    readOnly = false,
    locationExtra,
    onOpenTools,
    toolsLabel = 'Internal costs and schedule tools',
    onChanged,
    brandId,
}: EventPlanSurfaceProps & { brandId: number | null }) {
    const api = useScheduleApi();
    const instanceOwner = owner.type === 'package' ? null : { type: owner.type, id: owner.id };
    const instance = useInstanceScheduleData(instanceOwner, brandId);
    const [packageRaw, setPackageRaw] = useState<RawBundle | null>(null);
    const [packageError, setPackageError] = useState<string | null>(null);
    const [packageLoading, setPackageLoading] = useState(owner.type === 'package');
    const [sections, setSections] = useState<unknown[]>([]);
    const [dayEquipment, setDayEquipment] = useState<Record<string, Array<{ slot_type?: string | null; track_number?: number | null; equipment?: { item_name?: string | null } | null }>>>({});
    const [dayId, setDayId] = useState<number | null>(null);
    const [activityId, setActivityId] = useState<number | null>(null);
    const [context, setContext] = useState<PlanContext>('moments');
    const [scope, setScope] = useState<PlanScope>('activity');
    const [itemId, setItemId] = useState<string | null>(null);
    const [collapsed, setCollapsed] = useState<number[]>([]);
    const [status, setStatus] = useState<string | null>(null);
    const [momentReport, setMomentReport] = useState<MomentReadiness | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [dirty, setDirty] = useState(false);
    const [pendingActivityId, setPendingActivityId] = useState<number | null>(null);

    const loadPackage = useCallback(async () => {
        if (owner.type !== 'package') return;
        setPackageLoading(true);
        setPackageError(null);
        try {
            const [days, activities, subjects, locations, films, crew] = await Promise.all([
                scheduleApi.packageEventDays.getAll(owner.id),
                scheduleApi.packageActivities.getAll(owner.id),
                scheduleApi.packageEventDaySubjects.getAll(owner.id),
                scheduleApi.packageLocationSlots.getAll(owner.id),
                scheduleApi.packageFilms.getAll(owner.id).catch(() => []),
                crewSlotsApi.packageDay.getAll(owner.id).catch(() => []),
            ]);
            setPackageRaw({ days, activities, subjects, locations, crew, films });
        } catch (cause) {
            setPackageError(cause instanceof Error ? cause.message : 'The package plan could not be loaded.');
        } finally {
            setPackageLoading(false);
        }
    }, [owner]);

    useEffect(() => {
        if (owner.type === 'package') void loadPackage();
    }, [loadPackage, owner.type]);

    useEffect(() => {
        let cancelled = false;
        const readMap = (contents: unknown) => {
            const record = contents && typeof contents === 'object' ? contents as { day_equipment?: typeof dayEquipment } : null;
            return record?.day_equipment ?? {};
        };
        void (async () => {
            try {
                if (owner.type === 'project') {
                    const snapshot = await apiClient.get<{ package_contents_snapshot?: { contents?: unknown } | null }>(`/api/projects/${owner.id}/package-snapshot`);
                    if (!cancelled) setDayEquipment(readMap(snapshot.package_contents_snapshot?.contents));
                    return;
                }
                const id = owner.type === 'package' ? owner.id : packageId;
                if (!id) {
                    if (!cancelled) setDayEquipment({});
                    return;
                }
                const pkg = await apiClient.get<{ contents?: unknown }>(`/api/packages/${id}`);
                if (!cancelled) setDayEquipment(readMap(pkg.contents));
            } catch {
                if (!cancelled) setDayEquipment({});
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [owner, packageId]);

    const raw = owner.type === 'package'
        ? packageRaw
        : {
            days: instance.data.eventDays,
            activities: instance.data.activities,
            subjects: instance.data.subjects,
            locations: instance.data.locationSlots,
            crew: instance.data.crewSlots,
            films: instance.data.films,
        };

    const refresh = useCallback(async () => {
        if (owner.type === 'package') await loadPackage();
        else await instance.refresh();
        onChanged?.();
    }, [instance, loadPackage, onChanged, owner.type]);

    const dayIds = (raw?.days ?? []).map((day) => planDayKey(day)).filter((id) => id > 0);
    const dayKey = dayIds.join(',');

    useEffect(() => {
        if (!dayIds.length) {
            setSections([]);
            return;
        }
        let cancelled = false;
        void Promise.all(dayIds.map(async (id) => {
            const listed = await api.sections.list(id).catch(() => []);
            return listed.map((section) => (
                owner.type === 'package'
                    ? { ...section, package_event_day_id: id }
                    : { ...section, project_event_day_id: id }
            ));
        })).then((groups) => {
            if (!cancelled) setSections(groups.flat());
        });
        return () => {
            cancelled = true;
        };
    }, [api, dayKey, owner.type, raw?.activities]);

    const days = useMemo(() => buildPlanDays({
        days: raw?.days ?? [],
        activities: raw?.activities ?? [],
        subjects: raw?.subjects ?? [],
        locations: raw?.locations ?? [],
        crew: raw?.crew ?? [],
        films: raw?.films ?? [],
        sections,
        catalogue: owner.type === 'package',
        dayEquipment,
    }), [dayEquipment, owner.type, raw, sections]);

    useEffect(() => {
        if (dayId == null && days[0]) setDayId(days[0].id);
    }, [dayId, days]);

    const day = days.find((item) => item.id === dayId) ?? days[0] ?? null;

    useEffect(() => {
        if (!day) return;
        if (activityId != null && day.activities.some((activity) => activity.id === activityId)) return;
        if (day.activities[0]) setActivityId(day.activities[0].id);
    }, [activityId, day]);

    useEffect(() => {
        const hash = window.location.hash.replace(/^#/, '');
        if (hash === 'venues-section') setContext('locations');
        if (hash === 'subjects-section') setContext('people');
    }, []);

    const activity = day?.activities.find((item) => item.id === activityId) ?? null;
    const loading = owner.type === 'package' ? packageLoading : instance.loading;
    const loadError = owner.type === 'package' ? packageError : instance.error;
    const dateCopy = dateStatusCopy(dateStatus, dateDetail);

    const chooseActivity = (nextId: number) => {
        if (nextId === activityId) return;
        if (dirty) {
            setPendingActivityId(nextId);
            return;
        }
        setActivityId(nextId);
        setItemId(null);
        setPendingActivityId(null);
    };

    const chooseDay = (nextId: number) => {
        if (dirty) {
            setPendingActivityId(null);
            setError('Save or discard the open edit before changing day.');
            return;
        }
        setDayId(nextId);
        setActivityId(null);
        setItemId(null);
    };

    if (loading) {
        return <Typography sx={{ color: '#94a3b8' }}>Loading the event plan…</Typography>;
    }
    if (loadError) {
        return <Typography sx={{ color: '#f59e0b' }}>{loadError}</Typography>;
    }
    if (!day) {
        return (
            <Box sx={{ ...planPanelSx, px: 2.5, py: 3 }}>
                <Typography sx={{ color: '#cbd5e1' }}>
                    {owner.type === 'package'
                        ? 'This package has no event days yet.'
                        : 'Choose a package in Booking to build the event plan.'}
                </Typography>
            </Box>
        );
    }

    return (
        <Stack spacing={2} sx={{ minWidth: 0, width: '100%', maxWidth: 'calc(100vw - 272px)' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <Box>
                    <Typography sx={{ color: '#f8fafc', fontWeight: 700 }}>{day.name}</Typography>
                    <Typography sx={{ color: dateStatus === 'confirmed' || dateStatus === 'template' ? '#94a3b8' : '#f59e0b', fontSize: '0.8rem', maxWidth: 720 }}>
                        {dateCopy.heading} — {dateCopy.detail}
                    </Typography>
                </Box>
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                    {days.length > 1 && days.map((item) => (
                        <Button key={item.id} onClick={() => chooseDay(item.id)} aria-pressed={item.id === day.id} sx={dayButton(item.id === day.id)}>
                            {item.name}
                        </Button>
                    ))}
                    {onOpenTools && (
                        <Button onClick={onOpenTools} sx={{ textTransform: 'none', color: '#94a3b8' }}>{toolsLabel}</Button>
                    )}
                </Stack>
            </Box>

            <ReadinessNotes notes={productionReadiness([day], momentReport)} />
            {!readOnly && (
                <MissingMoments owner={owner} onApplied={refresh} onReport={setMomentReport} onStatus={setStatus} onError={setError} />
            )}

            <ScheduleTimeline day={day} selectedId={activity?.id ?? null} onSelect={chooseActivity} />

            {pendingActivityId != null && (
                <Typography role="status" sx={{ color: '#f59e0b', fontSize: '0.8rem' }}>
                    This edit is still open. Save or discard it before selecting another activity.
                </Typography>
            )}

            <Box sx={{ containerType: 'inline-size', minWidth: 0, maxWidth: '100%' }}>
            <Box sx={{
                display: 'grid',
                gridTemplateColumns: '1fr',
                gap: 1.5,
                alignItems: 'start',
                '@container (min-width: 640px)': {
                    gridTemplateColumns: '200px minmax(0, 1fr) minmax(220px, 280px)',
                },
            }}>
                <ActivityRail
                    day={day}
                    selectedId={activity?.id ?? null}
                    collapsed={collapsed}
                    readOnly={readOnly}
                    allowDayEdits={owner.type !== 'package' && !readOnly}
                    onToggleSection={(id) => setCollapsed((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])}
                    onSelect={chooseActivity}
                    onRefresh={refresh}
                    onStatus={setStatus}
                    onError={setError}
                />
                <ContextColumn
                    day={day}
                    activity={activity}
                    context={context}
                    scope={scope}
                    itemId={itemId}
                    locationExtra={locationExtra}
                    onContext={(next) => {
                        if (dirty) {
                            setError('Save or discard the open edit before changing context.');
                            return;
                        }
                        setContext(next);
                        setItemId(null);
                        setError(null);
                    }}
                    onScope={setScope}
                    onSelect={(nextItem, nextActivity) => {
                        if (dirty && nextActivity !== activityId) {
                            setPendingActivityId(nextActivity);
                            return;
                        }
                        setActivityId(nextActivity);
                        setItemId(nextItem);
                        setPendingActivityId(null);
                    }}
                />
                <PlanInspector
                    day={day}
                    activity={activity}
                    context={context}
                    itemId={itemId}
                    catalogue={owner.type === 'package'}
                    readOnly={readOnly}
                    onDirty={setDirty}
                    onRefresh={refresh}
                    onStatus={setStatus}
                    onError={setError}
                    onItem={setItemId}
                />
            </Box>
            </Box>
            {status && <Typography role="status" sx={{ color: '#86efac', fontSize: '0.78rem' }}>{status}</Typography>}
            {error && <Typography role="alert" sx={{ color: '#f87171', fontSize: '0.78rem' }}>{error}</Typography>}
        </Stack>
    );
}

function ScheduleTimeline({ day, selectedId, onSelect }: { day: PlanDay; selectedId: number | null; onSelect: (id: number) => void }) {
    const bounds = timelineBounds(day.activities.map((activity) => ({ start: activity.startMinutes, duration: activity.durationMinutes })));
    const lanes = packTimelineLanes(day.activities.map((activity) => ({
        id: activity.id,
        start: activity.timed ? activity.startMinutes : null,
        duration: activity.durationMinutes,
    })));
    if (day.activities.length === 0) {
        return (
            <Box sx={{ ...planPanelSx, px: 2, py: 3 }}>
                <Typography sx={{ color: '#94a3b8' }}>No activities on this day yet.</Typography>
            </Box>
        );
    }

    const timedCount = day.activities.filter((activity) => activity.timed).length;
    if (timedCount === 0) {
        return (
            <Box sx={{ ...planPanelSx, p: 1.5, minWidth: 0, maxWidth: '100%' }}>
                <Typography sx={{ color: '#64748b', fontSize: '0.72rem', mb: 1 }}>
                    Times are not set. This is the planned order, not a clock.
                </Typography>
                <Box sx={{ display: 'flex', gap: 1, overflowX: 'auto', pb: 0.5, minWidth: 0, maxWidth: '100%' }}>
                    {day.activities.map((activity) => {
                        const missing = activity.warnings.some((warning) => /camera/i.test(warning));
                        const selected = activity.id === selectedId;
                        return (
                            <Button
                                key={activity.id}
                                onClick={() => onSelect(activity.id)}
                                aria-pressed={selected}
                                sx={{
                                    flex: '0 0 auto',
                                    minWidth: 148,
                                    maxWidth: 220,
                                    justifyContent: 'flex-start',
                                    textTransform: 'none',
                                    color: '#e2e8f0',
                                    border: '1px solid',
                                    borderColor: selected ? '#3b82f6' : 'rgba(148,163,184,0.28)',
                                    borderLeftWidth: missing ? 3 : 1,
                                    borderLeftColor: missing ? '#f59e0b' : selected ? '#3b82f6' : 'rgba(148,163,184,0.28)',
                                    bgcolor: selected ? 'rgba(59,130,246,0.16)' : 'transparent',
                                    px: 1.25,
                                    py: 1,
                                }}
                            >
                                <Box sx={{ minWidth: 0, textAlign: 'left' }}>
                                    <Typography noWrap sx={{ fontSize: '0.78rem', fontWeight: 700 }}>{activity.name}</Typography>
                                    <Typography noWrap sx={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                                        {[durationLabel(activity.durationMinutes) || 'Duration not set', missing ? 'No camera' : ''].filter(Boolean).join(' · ')}
                                    </Typography>
                                </Box>
                            </Button>
                        );
                    })}
                </Box>
            </Box>
        );
    }

    const trackWidth = Math.max(1100, Math.round(bounds.span * 3.1));
    const laneCount = Math.max(1, ...lanes.map((lane) => lane.lane + 1));
    const hours: number[] = [];
    for (let minute = Math.ceil(bounds.origin / 60) * 60; minute <= bounds.origin + bounds.span; minute += 60) hours.push(minute);
    const untimed = day.activities.filter((activity) => !activity.timed);

    if (day.activities.length === 0) {
        return (
            <Box sx={{ ...planPanelSx, px: 2, py: 3 }}>
                <Typography sx={{ color: '#94a3b8' }}>No activities on this day yet.</Typography>
            </Box>
        );
    }

    return (
        <Box sx={{ ...planPanelSx, p: 1.5, minWidth: 0, maxWidth: '100%' }}>
            <Box sx={{ overflowX: 'auto', overflowY: 'hidden', minWidth: 0, maxWidth: '100%' }}>
                <Box sx={{ position: 'relative', width: trackWidth, height: 28 }}>
                    {hours.map((minute) => (
                        <Typography key={minute} sx={{ position: 'absolute', left: `${((minute - bounds.origin) / bounds.span) * 100}%`, transform: 'translateX(-50%)', fontSize: '0.68rem', color: '#64748b' }}>
                            {formatClock(`${Math.floor((minute / 60) % 24)}:${String(minute % 60).padStart(2, '0')}`)}
                        </Typography>
                    ))}
                </Box>
                <Box sx={{ position: 'relative', width: trackWidth, height: laneCount * 58 + 8 }}>
                    {lanes.map((lane) => {
                        const activity = day.activities.find((item) => item.id === lane.id);
                        if (!activity) return null;
                        const selected = activity.id === selectedId;
                        const overlap = activity.warnings.find((warning) => warning.includes('is also on'));
                        const missing = activity.warnings.find((warning) => /no camera/i.test(warning));
                        return (
                            <Tooltip key={activity.id} title={<TimelineTip activity={activity} />}>
                                <Button
                                    onClick={() => onSelect(activity.id)}
                                    aria-pressed={selected}
                                    sx={{
                                        ...planFocusSx,
                                        position: 'absolute',
                                        left: `${((lane.start - bounds.origin) / bounds.span) * 100}%`,
                                        top: lane.lane * 58 + 4,
                                        width: `${(lane.duration / bounds.span) * 100}%`,
                                        minWidth: 0,
                                        height: 50,
                                        justifyContent: 'flex-start',
                                        textTransform: 'none',
                                        px: 1,
                                        color: '#f8fafc',
                                        bgcolor: selected ? 'rgba(59,130,246,0.18)' : 'rgba(148,163,184,0.1)',
                                        border: '1px solid',
                                        borderColor: selected ? '#3b82f6' : 'rgba(148,163,184,0.28)',
                                        borderLeftWidth: overlap || missing ? 3 : 1,
                                        borderLeftColor: overlap || missing ? '#f59e0b' : undefined,
                                    }}
                                >
                                    <Box sx={{ minWidth: 0, textAlign: 'left' }}>
                                        <Typography noWrap sx={{ fontSize: '0.78rem', fontWeight: 700 }}>{activity.name}</Typography>
                                        <Typography noWrap sx={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                                            {[formatClock(activity.startTime), durationLabel(activity.durationMinutes), overlap ? 'Shared resource' : '', missing ? 'No camera' : ''].filter(Boolean).join(' · ')}
                                        </Typography>
                                    </Box>
                                </Button>
                            </Tooltip>
                        );
                    })}
                </Box>
            </Box>
            {untimed.length > 0 && (
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
                    {untimed.map((activity) => (
                        <Button key={activity.id} onClick={() => onSelect(activity.id)} aria-pressed={activity.id === selectedId} sx={dayButton(activity.id === selectedId)}>
                            {activity.name} · time not set
                        </Button>
                    ))}
                </Stack>
            )}
        </Box>
    );
}

function TimelineTip({ activity }: { activity: PlanActivity }) {
    return (
        <Box>
            <div>{activity.name}</div>
            <div>{[formatClock(activity.startTime), activity.endTime ? formatClock(activity.endTime) : '', durationLabel(activity.durationMinutes)].filter(Boolean).join(' · ') || 'Time not set'}</div>
            {activity.sectionName && <div>{activity.sectionName}</div>}
            {activity.warnings.map((warning) => <div key={warning}>{warning}</div>)}
        </Box>
    );
}

function ActivityRail({
    day,
    selectedId,
    collapsed,
    readOnly,
    allowDayEdits,
    onToggleSection,
    onSelect,
    onRefresh,
    onStatus,
    onError,
}: {
    day: PlanDay;
    selectedId: number | null;
    collapsed: number[];
    readOnly: boolean;
    allowDayEdits: boolean;
    onToggleSection: (id: number) => void;
    onSelect: (id: number) => void;
    onRefresh: () => Promise<void>;
    onStatus: (value: string | null) => void;
    onError: (value: string | null) => void;
}) {
    const api = useScheduleApi();
    const [activityName, setActivityName] = useState('');
    const [sectionName, setSectionName] = useState('');
    const [dayName, setDayName] = useState(day.name);
    const [sectionDrafts, setSectionDrafts] = useState<Record<number, string>>({});
    const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
    const rows = railRows(day);
    const orderedIds = rows.flatMap((row) => row.kind === 'activity' && row.activityId != null ? [row.activityId] : []);

    useEffect(() => { setDayName(day.name); }, [day.name]);

    const run = async (work: () => Promise<void>, message: string) => {
        onError(null);
        try {
            await work();
            await onRefresh();
            onStatus(message);
        } catch {
            onError('That change could not be saved.');
        }
    };

    return (
        <Box sx={{ ...planPanelSx, p: 1.25 }}>
            {allowDayEdits && (
                <Stack direction="row" spacing={0.75} sx={{ mb: 1 }}>
                    <TextField size="small" value={dayName} onChange={(event) => setDayName(event.target.value)} aria-label="Day name" sx={{ ...planFieldSx, flex: 1 }} />
                    <Button size="small" disabled={!dayName.trim() || dayName.trim() === day.name} onClick={() => { void run(async () => { await api.eventDays.update(day.id, { name: dayName.trim() }); }, 'Day name saved.'); }} sx={{ textTransform: 'none' }}>Save</Button>
                </Stack>
            )}
            {rows.map((row) => {
                if (row.kind === 'section') {
                    const open = row.sectionId != null && !collapsed.includes(row.sectionId);
                    return (
                        <Box key={row.id} sx={{ mt: 0.75 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <Button onClick={() => row.sectionId != null && onToggleSection(row.sectionId)} sx={{ textTransform: 'none', color: '#64748b', fontSize: '0.68rem', fontWeight: 700, minWidth: 0, px: 0.5 }} aria-expanded={open}>
                                    {open ? '▾' : '▸'}
                                </Button>
                                {readOnly || row.sectionId == null ? (
                                    <Typography sx={{ color: '#64748b', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.06em' }}>{row.label.toUpperCase()}</Typography>
                                ) : (
                                    <TextField size="small" value={sectionDrafts[row.sectionId] ?? row.label} onChange={(event) => setSectionDrafts((current) => ({ ...current, [row.sectionId!]: event.target.value }))} aria-label={`${row.label} heading`} sx={{ ...planFieldSx, flex: 1 }} />
                                )}
                            </Box>
                            {!readOnly && row.sectionId != null && (
                                <Stack direction="row" spacing={0.5} sx={{ pl: 3 }}>
                                    <Button size="small" disabled={(sectionDrafts[row.sectionId] ?? row.label).trim() === row.label || !(sectionDrafts[row.sectionId] ?? row.label).trim()} onClick={() => {
                                        const name = (sectionDrafts[row.sectionId!] ?? '').trim();
                                        void run(async () => { await api.sections.update(row.sectionId!, { name }); }, 'Section heading saved.');
                                    }} sx={{ textTransform: 'none', minWidth: 0, fontSize: '0.68rem' }}>Save</Button>
                                    <Button size="small" onClick={() => { void run(async () => { await api.sections.remove(row.sectionId!); }, 'Section heading removed. The activities stayed.'); }} sx={{ textTransform: 'none', color: '#64748b', minWidth: 0, fontSize: '0.68rem' }}>Remove heading</Button>
                                </Stack>
                            )}
                        </Box>
                    );
                }
                if (row.sectionId != null && collapsed.includes(row.sectionId)) return null;
                const selected = row.activityId === selectedId;
                return (
                    <Button
                        key={row.id}
                        fullWidth
                        onClick={() => row.activityId != null && onSelect(row.activityId)}
                        aria-pressed={selected}
                        sx={{
                            ...planFocusSx,
                            justifyContent: 'space-between',
                            textTransform: 'none',
                            color: selected ? '#f8fafc' : '#cbd5e1',
                            bgcolor: selected ? 'rgba(59,130,246,0.14)' : 'transparent',
                            borderRadius: 1,
                            pl: 1 + row.depth * 1.5,
                            py: 0.55,
                        }}
                    >
                        <Box sx={{ minWidth: 0, textAlign: 'left' }}>
                            <Typography noWrap sx={{ fontSize: '0.82rem' }}>{row.label}</Typography>
                            {row.warning && <Typography noWrap sx={{ fontSize: '0.68rem', color: '#f59e0b' }}>{row.warning}</Typography>}
                        </Box>
                        <Typography component="span" sx={{ color: '#64748b', fontSize: '0.7rem', ml: 1, flexShrink: 0 }}>{row.timing}</Typography>
                    </Button>
                );
            })}
            {!readOnly && selectedId != null && (
                <ActivityMoves day={day} activityId={selectedId} orderedIds={orderedIds} confirmRemove={confirmRemoveId === selectedId} onConfirmRemove={setConfirmRemoveId} onRun={run} />
            )}
            {!readOnly && (
                <Stack spacing={0.75} sx={{ mt: 1.5 }}>
                    <TextField size="small" placeholder="Add an activity" value={activityName} onChange={(event) => setActivityName(event.target.value)} sx={planFieldSx} />
                    <Button size="small" disabled={!activityName.trim()} onClick={() => {
                        const name = activityName.trim();
                        void run(async () => {
                            await api.activities.create(day.id, { name, order_index: day.activities.length });
                            setActivityName('');
                        }, `${name} added.`);
                    }} sx={{ textTransform: 'none' }}>Add activity</Button>
                    <TextField size="small" placeholder="Add a section heading" value={sectionName} onChange={(event) => setSectionName(event.target.value)} sx={planFieldSx} />
                    <Button size="small" disabled={!sectionName.trim()} onClick={() => {
                        const name = sectionName.trim();
                        void run(async () => {
                            await api.sections.create(day.id, { name, order_index: day.sections.length });
                            setSectionName('');
                        }, `${name} added.`);
                    }} sx={{ textTransform: 'none' }}>Add section</Button>
                </Stack>
            )}
        </Box>
    );
}

function ActivityMoves({
    day,
    activityId,
    orderedIds,
    confirmRemove,
    onConfirmRemove,
    onRun,
}: {
    day: PlanDay;
    activityId: number;
    orderedIds: number[];
    confirmRemove: boolean;
    onConfirmRemove: (id: number | null) => void;
    onRun: (work: () => Promise<void>, message: string) => Promise<void>;
}) {
    const api = useScheduleApi();
    const activity = day.activities.find((item) => item.id === activityId);
    const index = orderedIds.indexOf(activityId);
    if (!activity || index < 0) return null;
    const swap = (direction: -1 | 1) => {
        const other = day.activities.find((item) => item.id === orderedIds[index + direction]);
        if (!other) return;
        const bothTimed = activity.timed && other.timed;
        const neitherTimed = !activity.timed && !other.timed;
        void onRun(async () => {
            await api.activities.update(activity.id, {
                order_index: other.orderIndex,
                ...(bothTimed || neitherTimed ? { start_time: other.startTime, end_time: other.endTime } : {}),
            });
            await api.activities.update(other.id, {
                order_index: activity.orderIndex,
                ...(bothTimed || neitherTimed ? { start_time: activity.startTime, end_time: activity.endTime } : {}),
            });
        }, bothTimed ? 'Activity times swapped.' : 'Activity order saved.');
    };
    return (
        <Stack spacing={0.5} sx={{ mt: 1 }}>
            <Stack direction="row" spacing={0.5}>
                <Button size="small" disabled={index === 0} onClick={() => swap(-1)} sx={{ textTransform: 'none', fontSize: '0.72rem' }}>Earlier</Button>
                <Button size="small" disabled={index === orderedIds.length - 1} onClick={() => swap(1)} sx={{ textTransform: 'none', fontSize: '0.72rem' }}>Later</Button>
            </Stack>
            {activity.moments.length > 0 ? (
                <Typography sx={{ color: '#64748b', fontSize: '0.68rem' }}>Remove its moments before removing this activity. Film edits stay with those moments.</Typography>
            ) : confirmRemove ? (
                <Stack direction="row" spacing={0.5}>
                    <Button size="small" onClick={() => { void onRun(async () => { await api.activities.delete(activity.id); onConfirmRemove(null); }, `${activity.name} removed.`); }} sx={{ textTransform: 'none', fontSize: '0.72rem', color: '#f59e0b' }}>Remove</Button>
                    <Button size="small" onClick={() => onConfirmRemove(null)} sx={{ textTransform: 'none', fontSize: '0.72rem' }}>Cancel</Button>
                </Stack>
            ) : (
                <Button size="small" onClick={() => onConfirmRemove(activity.id)} sx={{ textTransform: 'none', fontSize: '0.72rem', color: '#f59e0b', justifyContent: 'flex-start' }}>Remove activity</Button>
            )}
        </Stack>
    );
}

function ContextColumn({
    day,
    activity,
    context,
    scope,
    itemId,
    locationExtra,
    onContext,
    onScope,
    onSelect,
}: {
    day: PlanDay;
    activity: PlanActivity | null;
    context: PlanContext;
    scope: PlanScope;
    itemId: string | null;
    locationExtra?: React.ReactNode;
    onContext: (context: PlanContext) => void;
    onScope: (scope: PlanScope) => void;
    onSelect: (itemId: string, activityId: number) => void;
}) {
    const items = activity ? contextItems(day, activity, context, scope) : [];
    const summaryPeople = context === 'people' && activity
        ? uniquePeople(scope === 'day' ? day.activities.flatMap((item) => item.people) : activity.people)
        : [];
    const summary = summaryPeople.length ? peopleSummary(summaryPeople) : '';
    return (
        <Box sx={{ ...planPanelSx, p: 1.5 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', mb: 1 }}>
                <Typography sx={{ color: '#f8fafc', fontWeight: 700 }}>{scope === 'day' ? day.name : activity?.name || 'Select an activity'}</Typography>
                <Box>
                    <Button size="small" onClick={() => onScope('activity')} aria-pressed={scope === 'activity'} sx={scopeButton(scope === 'activity')}>This activity</Button>
                    <Button size="small" onClick={() => onScope('day')} aria-pressed={scope === 'day'} sx={scopeButton(scope === 'day')}>Entire day</Button>
                </Box>
            </Box>
            <Box role="tablist" aria-label="Event context" sx={{ display: 'flex', gap: 0.25, flexWrap: 'wrap', mb: 1.25 }}>
                {CONTEXTS.map((item) => (
                    <Button key={item.id} role="tab" aria-selected={context === item.id} onClick={() => onContext(item.id)} sx={{ ...planFocusSx, textTransform: 'none', fontWeight: 700, fontSize: '0.8rem', color: context === item.id ? '#f8fafc' : '#94a3b8', borderBottom: context === item.id ? '2px solid #3b82f6' : '2px solid transparent', borderRadius: 0, minWidth: 0, px: 1 }}>
                        {item.label}
                    </Button>
                ))}
            </Box>
            {summary && <Typography sx={{ color: '#94a3b8', fontSize: '0.78rem', mb: 1 }}>{summary}</Typography>}
            {context === 'locations' && locationExtra}
            {context === 'equipment' && activity && scope === 'activity' && (
                <Typography sx={{ color: '#94a3b8', fontSize: '0.78rem', mb: 1 }}>
                    {coverageSummary(activity.coverageSlots).label}. {coverageSummary(activity.coverageSlots).missingCamera ? 'No camera is assigned. Nothing is added automatically.' : 'These are assigned to this activity, not merely available on the day.'}
                </Typography>
            )}
            <Stack spacing={0.25}>
                {items.map((item) => (
                    <Button key={item.id} onClick={() => onSelect(item.id, item.activityId)} aria-pressed={itemId === item.id} sx={{ ...planFocusSx, justifyContent: 'flex-start', textAlign: 'left', textTransform: 'none', color: '#e2e8f0', bgcolor: itemId === item.id ? 'rgba(59,130,246,0.12)' : 'transparent', borderRadius: 1 }}>
                        <Box>
                            <Typography sx={{ fontSize: '0.84rem' }}>{item.label}</Typography>
                            <Typography sx={{ fontSize: '0.72rem', color: item.warning ? '#f59e0b' : '#64748b' }}>{item.warning || item.detail}</Typography>
                        </Box>
                    </Button>
                ))}
                {items.length === 0 && (
                    <Typography sx={{ color: '#64748b', fontSize: '0.82rem' }}>{emptyContext(context, scope)}</Typography>
                )}
            </Stack>
        </Box>
    );
}

function PlanInspector({
    day,
    activity,
    context,
    itemId,
    catalogue,
    readOnly,
    onDirty,
    onRefresh,
    onStatus,
    onError,
    onItem,
}: {
    day: PlanDay;
    activity: PlanActivity | null;
    context: PlanContext;
    itemId: string | null;
    catalogue: boolean;
    readOnly: boolean;
    onDirty: (dirty: boolean) => void;
    onRefresh: () => Promise<void>;
    onStatus: (value: string | null) => void;
    onError: (value: string | null) => void;
    onItem: (id: string | null) => void;
}) {
    const api = useScheduleApi();
    const items = activity ? contextItems(day, activity, context, 'day') : [];
    const selected = items.find((item) => item.id === itemId) ?? null;
    const moment = selected?.kind === 'moments' ? activity?.moments.find((item) => `moment-${item.id}` === selected.id) ?? findMoment(day, selected.id) : null;
    const [draft, setDraft] = useState<string>('');
    const [baseline, setBaseline] = useState('');
    const [saving, setSaving] = useState(false);
    const [confirmRemove, setConfirmRemove] = useState(false);
    const [filmNames, setFilmNames] = useState<string[]>([]);
    const dirty = draft !== baseline;

    useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
    useEffect(() => {
        const next = JSON.stringify(editorSeed(activity, moment, context, selected));
        setDraft(next);
        setBaseline(next);
        setConfirmRemove(false);
    }, [activity?.id, moment?.id, context, selected?.id]);

    useEffect(() => {
        if (!dirty) return undefined;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setDraft(baseline);
                onStatus('Edits discarded.');
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [baseline, dirty, onStatus]);

    const seed = safeParse(draft);
    const update = (patch: Record<string, unknown>) => setDraft(JSON.stringify({ ...seed, ...patch }));

    const save = async () => {
        if (!activity || readOnly) return;
        setSaving(true);
        onError(null);
        try {
            if (seed.kind === 'moment' && moment) {
                await api.moments.update(moment.id, {
                    name: String(seed.name || moment.name),
                    description: String(seed.description || ''),
                    duration_seconds: Number(seed.duration) || undefined,
                });
                const slots = Array.isArray(seed.slots) ? seed.slots.filter((slot): slot is string => typeof slot === 'string') : [];
                const mode = seed.mode === 'CUSTOM' ? 'CUSTOM' : 'INHERIT';
                const coverageChanged = mode !== moment.coverageMode || slots.join('|') !== moment.customSlots.join('|');
                if (coverageChanged) {
                    if (catalogue) await scheduleApi.packageActivityMoments.setCoverage(moment.id, mode, slots);
                    else await scheduleApi.instanceMoments.setCoverage(moment.id, mode, slots);
                }
            } else {
                const start = textOrNull(seed.start);
                const end = textOrNull(seed.end);
                await api.activities.update(activity.id, {
                    name: String(seed.name || activity.name),
                    description: String(seed.description || ''),
                    start_time: start,
                    end_time: end,
                    duration_minutes: Number(seed.durationMinutes) || undefined,
                    section_id: seed.sectionId === '' || seed.sectionId == null ? null : Number(seed.sectionId),
                });
                const slots = Array.isArray(seed.slots) ? seed.slots.filter((slot): slot is string => typeof slot === 'string') : activity.coverageSlots;
                if (slots.join('|') !== activity.coverageSlots.join('|')) {
                    if (catalogue) await scheduleApi.packageActivities.setCoverage(activity.id, slots);
                    else await scheduleApi.projectActivities.setCoverage(activity.id, slots);
                }
            }
            await onRefresh();
            onStatus('Saved.');
            setBaseline(draft);
        } catch {
            onError('The change could not be saved.');
        } finally {
            setSaving(false);
        }
    };

    if (!activity) {
        return <Box sx={{ ...planPanelSx, p: 1.5 }}><Typography sx={{ color: '#94a3b8' }}>Select an activity.</Typography></Box>;
    }

    const options = slotOptions(day);
    const editedMoment = context === 'moments' && seed.kind === 'moment' ? moment : null;
    const editActivity = !readOnly && context === 'moments' && !editedMoment;
    const editMoment = !readOnly && editedMoment != null;
    return (
        <Box sx={{ ...planPanelSx, p: 1.5 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b' }}>
                {editedMoment ? 'Moment' : contextLabel(context, selected)}
            </Typography>
            <Typography sx={{ color: '#f8fafc', fontWeight: 700, mt: 0.5 }}>{editedMoment ? editedMoment.name : selected?.label || activity.name}</Typography>
            {selected?.warning && <Typography sx={{ color: '#f59e0b', fontSize: '0.78rem', mt: 0.75 }}>{selected.warning}</Typography>}

            {(editActivity || editMoment) && (
                <Stack spacing={1} sx={{ mt: 1.25 }}>
                    <TextField size="small" label="Name" value={String(seed.name ?? '')} onChange={(event) => update({ name: event.target.value })} sx={planFieldSx} />
                    {seed.kind === 'activity' && (
                        <Stack direction="row" spacing={1}>
                            <TextField size="small" label="Start" value={String(seed.start ?? '')} onChange={(event) => update({ start: event.target.value })} sx={planFieldSx} />
                            <TextField size="small" label="End" value={String(seed.end ?? '')} onChange={(event) => update({ end: event.target.value })} sx={planFieldSx} />
                        </Stack>
                    )}
                    {seed.kind === 'activity' && (
                        <TextField size="small" label="Duration minutes" value={String(seed.durationMinutes ?? '')} onChange={(event) => update({ durationMinutes: event.target.value })} sx={planFieldSx} />
                    )}
                    {seed.kind === 'moment' && (
                        <TextField size="small" label="Duration seconds" value={String(seed.duration ?? '')} onChange={(event) => update({ duration: event.target.value })} sx={planFieldSx} />
                    )}
                    <TextField size="small" label="Description" value={String(seed.description ?? '')} onChange={(event) => update({ description: event.target.value })} multiline minRows={2} sx={planFieldSx} />
                    {seed.kind === 'activity' && (
                        <TextField size="small" select label="Section" value={String(seed.sectionId ?? '')} onChange={(event) => update({ sectionId: event.target.value })} SelectProps={{ native: true }} sx={planFieldSx}>
                            <option value="">No section</option>
                            {day.sections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
                        </TextField>
                    )}
                    {seed.kind === 'moment' && (
                        <Stack direction="row" spacing={1}>
                            <Button size="small" onClick={() => update({ mode: 'INHERIT', slots: [] })} sx={scopeButton(seed.mode !== 'CUSTOM')}>Inherit coverage</Button>
                            <Button size="small" onClick={() => update({ mode: 'CUSTOM', slots: editedMoment?.customSlots ?? [] })} sx={scopeButton(seed.mode === 'CUSTOM')}>Custom coverage</Button>
                        </Stack>
                    )}
                    {(seed.kind === 'activity' || seed.mode === 'CUSTOM') && (
                        <CoverageDraft options={options} slots={Array.isArray(seed.slots) ? seed.slots.filter((slot): slot is string => typeof slot === 'string') : []} onChange={(slots) => update({ slots })} />
                    )}
                    <Stack direction="row" spacing={1}>
                        <Button size="small" variant="contained" disabled={!dirty || saving} onClick={() => { void save(); }} sx={{ textTransform: 'none' }}>Save</Button>
                        <Button size="small" disabled={!dirty || saving} onClick={() => { setDraft(baseline); onStatus('Edits discarded.'); }} sx={{ textTransform: 'none' }}>Cancel</Button>
                    </Stack>
                </Stack>
            )}

            {editedMoment && <MomentFilms moment={editedMoment} activity={activity} catalogue={catalogue} readOnly={readOnly} onRefresh={onRefresh} onStatus={onStatus} onError={onError} onFilmNames={setFilmNames} />}

            {context === 'equipment' && selected && (
                <GearDetail day={day} activity={activity} item={selected} />
            )}
            {context === 'locations' && selected && (
                <PlaceDetail day={day} item={selected} />
            )}
            {context === 'people' && !readOnly && (
                <DayMembership day={day} activity={activity} kind="people" onRefresh={onRefresh} onStatus={onStatus} onError={onError} />
            )}
            {context === 'locations' && !readOnly && (
                <DayMembership day={day} activity={activity} kind="locations" onRefresh={onRefresh} onStatus={onStatus} onError={onError} />
            )}
            {context === 'crew' && !readOnly && (
                <DayMembership day={day} activity={activity} kind="crew" onRefresh={onRefresh} onStatus={onStatus} onError={onError} />
            )}
            {context === 'films' && selected && activity.films.find((film) => film.id === selected.id)?.href && (
                <Button href={activity.films.find((film) => film.id === selected.id)?.href || undefined} sx={{ textTransform: 'none', mt: 1, px: 0 }}>
                    Open in Content Builder
                </Button>
            )}

            {editedMoment && !readOnly && (
                <Box sx={{ mt: 1.5 }}>
                    <Stack direction="row" spacing={0.75} sx={{ mb: 1 }}>
                        <Button size="small" onClick={() => { void moveMoment(api, activity, editedMoment.id, -1, onRefresh, onStatus, onError); }} sx={{ textTransform: 'none' }}>Earlier</Button>
                        <Button size="small" onClick={() => { void moveMoment(api, activity, editedMoment.id, 1, onRefresh, onStatus, onError); }} sx={{ textTransform: 'none' }}>Later</Button>
                    </Stack>
                    {editedMoment.removed ? (
                        <Button size="small" onClick={() => { void runMoment(catalogue, editedMoment.id, 'restore', onRefresh, onStatus, onError); }} sx={{ textTransform: 'none' }}>Restore moment</Button>
                    ) : confirmRemove ? (
                        <Stack spacing={0.75}>
                            <Typography sx={{ color: '#f59e0b', fontSize: '0.78rem' }}>
                                Remove {editedMoment.name}? {filmNames.length ? `${filmNames.join(' and ')} will be marked Needs review. Their music, notes and durations stay.` : 'No film is linked to this moment.'}
                            </Typography>
                            <Stack direction="row" spacing={1}>
                                <Button size="small" onClick={() => { void runMoment(catalogue, editedMoment.id, 'remove', onRefresh, onStatus, onError); }} sx={{ textTransform: 'none' }}>Remove</Button>
                                <Button size="small" onClick={() => setConfirmRemove(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
                            </Stack>
                        </Stack>
                    ) : (
                        <Button size="small" onClick={() => setConfirmRemove(true)} sx={{ textTransform: 'none', color: '#f59e0b' }}>Remove moment</Button>
                    )}
                </Box>
            )}
            {!readOnly && !editedMoment && context === 'moments' && (
                <AddMoment activity={activity} onCreated={(id) => onItem(`moment-${id}`)} onRefresh={onRefresh} onStatus={onStatus} onError={onError} />
            )}
        </Box>
    );
}

function CoverageDraft({ options, slots, onChange }: { options: Array<{ key: string; label: string }>; slots: string[]; onChange: (slots: string[]) => void }) {
    const assigned = slots.filter((slot) => slot !== 'none');
    const omitted = slots.length === 1 && slots[0] === 'none';
    const toggle = (key: string) => {
        const without = assigned.filter((slot) => slot !== key && slot !== 'none');
        onChange(assigned.includes(key) ? without : [...without, key]);
    };
    return (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
            <Button size="small" aria-pressed={omitted} onClick={() => onChange(omitted ? [] : ['none'])} sx={{ textTransform: 'none', fontSize: '0.75rem', color: omitted ? '#f8fafc' : '#94a3b8', border: '1px solid', borderColor: omitted ? 'rgba(148,163,184,0.7)' : 'rgba(148,163,184,0.24)' }}>
                No coverage
            </Button>
            {options.map((option) => {
                const on = assigned.includes(option.key);
                return (
                    <Button key={option.key} size="small" aria-pressed={on} onClick={() => toggle(option.key)} sx={{ textTransform: 'none', fontSize: '0.75rem', color: on ? '#f8fafc' : '#94a3b8', border: '1px solid', borderColor: on ? 'rgba(59,130,246,0.7)' : 'rgba(148,163,184,0.24)' }}>
                        {option.label}
                    </Button>
                );
            })}
            {options.length === 0 && (
                <Typography sx={{ color: '#64748b', fontSize: '0.78rem' }}>No camera or microphone is on this day yet. Choosing one later assigns it. Nothing is assigned by leaving this unset.</Typography>
            )}
        </Box>
    );
}

function ReadinessNotes({ notes }: { notes: string[] }) {
    if (notes.length === 0) return null;
    return (
        <Box sx={{ px: 1.5, py: 1, borderRadius: 2, border: '1px solid rgba(148,163,184,0.16)' }}>
            <Typography sx={{ color: '#94a3b8', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.04em' }}>PRODUCTION READINESS</Typography>
            {notes.map((note) => (
                <Typography key={note} sx={{ color: '#cbd5e1', fontSize: '0.78rem', mt: 0.35 }}>{note}</Typography>
            ))}
        </Box>
    );
}

type MomentPreview = {
    source?: { status?: string; name?: string | null };
    activities: Array<{
        activityName: string;
        classification?: string;
        stays: string[];
        removed?: string[];
        willAdd: string[];
        unchangedMoments: string[];
    }>;
};

function MissingMoments({
    owner,
    onApplied,
    onReport,
    onStatus,
    onError,
}: {
    owner: EventPlanSurfaceProps['owner'];
    onApplied: () => Promise<void>;
    onReport: (value: MomentReadiness | null) => void;
    onStatus: (value: string | null) => void;
    onError: (value: string | null) => void;
}) {
    const [preview, setPreview] = useState<MomentPreview | null>(null);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const path = owner.type === 'package'
        ? `/api/schedule/packages/${owner.id}/missing-moments`
        : owner.type === 'project'
            ? `/api/schedule/projects/${owner.id}/missing-moments`
            : `/api/schedule/inquiries/${owner.id}/missing-moments`;
    const load = async (show: boolean) => {
        setBusy(true);
        if (show) setOpen(true);
        try {
            const next = await apiClient.get<MomentPreview>(path);
            setPreview(next);
            const rows = next.activities ?? [];
            onReport({
                sourceStatus: next.source?.status || 'NONE',
                sourceName: next.source?.name ?? null,
                missing: rows.filter((row) => row.classification === 'missing').length,
                noDefault: rows.filter((row) => row.classification === 'no-default').length,
                removed: rows.filter((row) => row.classification === 'removed').length,
            });
        } catch {
            if (show) onError('The moment preview could not be loaded.');
        } finally {
            setBusy(false);
        }
    };
    useEffect(() => { void load(false); }, [path]);
    const additions = preview?.activities.reduce((sum, activity) => sum + activity.willAdd.length, 0) ?? 0;
    const interesting = (preview?.activities ?? []).filter((activity) => activity.classification === 'missing' || activity.classification === 'removed' || activity.willAdd.length > 0);
    const sourceLabel = preview?.source?.status === 'DRAFT'
        ? `Unpublished blueprint: ${preview.source.name || 'draft'}. Nothing is added until you apply it.`
        : preview?.source?.status === 'PUBLISHED'
            ? `Published template: ${preview.source.name || 'wedding day'}.`
            : 'No blueprint is attached. Nothing will be inferred from a draft.';
    return (
        <Box>
            <Button size="small" disabled={busy} onClick={() => { void load(true); }} sx={{ textTransform: 'none', color: '#94a3b8' }}>
                {busy ? 'Checking moments…' : 'Preview missing moments'}
            </Button>
            {open && preview && (
                <Box sx={{ mt: 1, px: 1.5, py: 1, borderRadius: 2, border: '1px solid rgba(148,163,184,0.16)' }}>
                    <Typography sx={{ color: '#94a3b8', fontSize: '0.75rem', mb: 0.75 }}>{sourceLabel}</Typography>
                    {interesting.length === 0 && (
                        <Typography sx={{ color: '#94a3b8', fontSize: '0.78rem' }}>No configured moments are missing. Activities without a template stay as they are.</Typography>
                    )}
                    {interesting.map((activity) => (
                        <Box key={activity.activityName} sx={{ mb: 0.75 }}>
                            <Typography sx={{ color: '#f8fafc', fontSize: '0.78rem', fontWeight: 700 }}>{activity.activityName}</Typography>
                            <Typography sx={{ color: '#94a3b8', fontSize: '0.75rem' }}>
                                Stays: {activity.stays.length ? activity.stays.join(', ') : 'none'}
                                {activity.removed?.length ? ` · Removed on purpose: ${activity.removed.join(', ')}` : ''}
                                {activity.willAdd.length ? ` · Will add: ${activity.willAdd.join(', ')}` : ' · Nothing to add'}
                            </Typography>
                        </Box>
                    ))}
                    <Button size="small" disabled={additions === 0 || busy} onClick={() => {
                        void (async () => {
                            setBusy(true);
                            try {
                                const result = await apiClient.post<{ created: number }>(`${path}/apply`, {});
                                setPreview(null);
                                await onApplied();
                                onStatus(result.created ? `Added ${result.created} moments. Existing moments were left as they are.` : 'Nothing was added.');
                            } catch {
                                onError('The moments could not be added.');
                            } finally {
                                setBusy(false);
                            }
                        })();
                    }} sx={{ textTransform: 'none' }}>
                        Add the suggested moments
                    </Button>
                </Box>
            )}
        </Box>
    );
}

function MomentFilms({
    moment,
    activity,
    catalogue,
    readOnly,
    onRefresh,
    onStatus,
    onError,
    onFilmNames,
}: {
    moment: PlanMoment;
    activity: PlanActivity;
    catalogue: boolean;
    readOnly: boolean;
    onRefresh: () => Promise<void>;
    onStatus: (value: string | null) => void;
    onError: (value: string | null) => void;
    onFilmNames?: (names: string[]) => void;
}) {
    const [preview, setPreview] = useState<FilmPreview | null>(null);
    const [target, setTarget] = useState('');
    const api = useScheduleApi();
    useEffect(() => {
        let cancelled = false;
        const load = catalogue
            ? scheduleApi.packageActivityMoments.removalPreview(moment.id)
            : scheduleApi.instanceMoments.removalPreview(moment.id);
        load.then((next) => {
            if (cancelled) return;
            const films = next as FilmPreview;
            setPreview(films);
            onFilmNames?.([...new Set((films?.films ?? []).map((film) => film.filmName))]);
        }).catch(() => { if (!cancelled) setPreview(null); });
        return () => { cancelled = true; };
    }, [catalogue, moment.id]);

    const coverage = momentCoverage(moment, activity.coverageSlots);
    return (
        <Stack spacing={0.75} sx={{ mt: 1.5 }}>
            <Typography sx={{ color: '#94a3b8', fontSize: '0.8rem' }}>{coverage.label}</Typography>
            {(preview?.films ?? []).map((film) => {
                const presentation = presentMomentLink(film.linkState, moment.removed);
                return (
                    <Box key={`${film.kind}-${film.usageId}`}>
                        <Typography sx={{ color: '#e2e8f0', fontSize: '0.82rem' }}>{film.filmName}</Typography>
                        <Typography sx={{ color: '#94a3b8', fontSize: '0.75rem' }}>
                            {film.sceneName} · {treatmentLabel(film.treatment)} · {linkPresentationLabel(presentation)}
                            {film.musicName ? ` · ${film.musicScope === 'scene' ? 'Scene music' : 'Moment music'}: ${film.musicName}${film.artist ? ` — ${film.artist}` : ''}` : ''}
                        </Typography>
                        {!catalogue && !readOnly && (film.kind === 'moment' || film.kind === 'beat') && (
                            <FilmUsageEditor film={film} onRefresh={onRefresh} onStatus={onStatus} onError={onError} />
                        )}
                        {film.filmId != null && (
                            <Button href={catalogue ? `/films/${film.filmId}` : `/instance-films/${film.filmId}`} sx={{ textTransform: 'none', px: 0, minWidth: 0, fontSize: '0.75rem' }}>
                                Open in Content Builder
                            </Button>
                        )}
                        {!readOnly && presentation === 'needs-review' && film.kind === 'moment' && (
                            <Stack direction="row" spacing={0.75} sx={{ mt: 0.5 }}>
                                <TextField size="small" select value={target} onChange={(event) => setTarget(event.target.value)} SelectProps={{ native: true }} sx={{ ...planFieldSx, flex: 1 }}>
                                    <option value="">Relink to…</option>
                                    {(preview?.relinkTargets ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                                </TextField>
                                <Button size="small" disabled={!target} onClick={() => {
                                    void (async () => {
                                        try {
                                            if (catalogue) await scheduleApi.packageActivityMoments.relinkFilmMoment(film.usageId, Number(target));
                                            else await scheduleApi.instanceMoments.relinkFilmMoment(film.usageId, Number(target));
                                            await onRefresh();
                                            onStatus('Relinked this film usage only.');
                                        } catch {
                                            onError('The film usage could not be relinked.');
                                        }
                                    })();
                                }} sx={{ textTransform: 'none' }}>Relink</Button>
                            </Stack>
                        )}
                    </Box>
                );
            })}
            {preview && preview.films.length === 0 && (
                <Typography sx={{ color: '#64748b', fontSize: '0.78rem' }}>This moment is not used in a film yet. Removing it keeps the row for review rather than erasing it.</Typography>
            )}
            <Typography sx={{ color: '#64748b', fontSize: '0.75rem' }}>
                Duration, music and editing notes belong to each film usage. Changing them in Content Builder does not change this scheduled moment or another film.
            </Typography>
        </Stack>
    );
}

function FilmUsageEditor({
    film,
    onRefresh,
    onStatus,
    onError,
}: {
    film: FilmUsage;
    onRefresh: () => Promise<void>;
    onStatus: (value: string | null) => void;
    onError: (value: string | null) => void;
}) {
    const [music, setMusic] = useState(film.musicName ?? '');
    const [artist, setArtist] = useState(film.artist ?? '');
    const [notes, setNotes] = useState(film.notes ?? '');
    const [duration, setDuration] = useState(film.durationSeconds == null ? '' : String(film.durationSeconds));
    const [confirmFilmRemove, setConfirmFilmRemove] = useState(false);
    useEffect(() => {
        setMusic(film.musicName ?? '');
        setArtist(film.artist ?? '');
        setNotes(film.notes ?? '');
        setDuration(film.durationSeconds == null ? '' : String(film.durationSeconds));
        setConfirmFilmRemove(false);
    }, [film.usageId, film.kind, film.musicName, film.artist, film.notes, film.durationSeconds]);
    const dirty = music !== (film.musicName ?? '') || artist !== (film.artist ?? '') || notes !== (film.notes ?? '') || duration !== (film.durationSeconds == null ? '' : String(film.durationSeconds));
    const discard = () => {
        setMusic(film.musicName ?? '');
        setArtist(film.artist ?? '');
        setNotes(film.notes ?? '');
        setDuration(film.durationSeconds == null ? '' : String(film.durationSeconds));
        onStatus('Edits discarded.');
    };
    useEffect(() => {
        if (!dirty) return undefined;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            discard();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [dirty, film.musicName, film.artist, film.notes, film.durationSeconds]);
    const save = async () => {
        try {
            const seconds = Number(duration);
            if (film.kind === 'beat') {
                await instanceFilmsApi.beats.update(film.usageId, {
                    notes,
                    ...(Number.isFinite(seconds) && seconds > 0 ? { duration_seconds: seconds } : {}),
                });
            } else if (film.kind === 'moment' && Number.isFinite(seconds) && seconds > 0) {
                await instanceFilmsApi.moments.update(film.usageId, { duration: seconds });
            }
            if (music.trim() && music.trim() !== (film.musicName ?? '')) {
                const payload = { music_name: music.trim(), artist: artist.trim() || undefined, music_type: film.musicType || 'MODERN' };
                if (film.musicScope === 'scene' && film.sceneId) await instanceFilmsApi.music.upsertScene(film.sceneId, payload);
                else if (film.kind === 'moment') await instanceFilmsApi.music.upsertMoment(film.usageId, { ...payload, overrides_scene_music: true });
            } else if (artist !== (film.artist ?? '') && film.musicName) {
                const payload = { music_name: (music.trim() || film.musicName), artist: artist.trim() || undefined, music_type: film.musicType || 'MODERN' };
                if (film.musicScope === 'scene' && film.sceneId) await instanceFilmsApi.music.upsertScene(film.sceneId, payload);
                else if (film.kind === 'moment') await instanceFilmsApi.music.upsertMoment(film.usageId, { ...payload, overrides_scene_music: true });
            }
            await onRefresh();
            onStatus('Film usage saved. The scheduled moment was left unchanged.');
        } catch {
            onError('The film usage could not be saved.');
        }
    };
    return (
        <Stack spacing={0.75} sx={{ mt: 0.75, mb: 1 }}>
            <TextField size="small" label={film.musicScope === 'scene' ? 'Scene music' : 'Moment music'} value={music} onChange={(event) => setMusic(event.target.value)} sx={planFieldSx} />
            <TextField size="small" label="Artist" value={artist} onChange={(event) => setArtist(event.target.value)} sx={planFieldSx} />
            <TextField size="small" label="Film duration seconds" value={duration} onChange={(event) => setDuration(event.target.value)} sx={planFieldSx} />
            {film.kind === 'beat' && (
                <TextField size="small" label="Editing note" value={notes} onChange={(event) => setNotes(event.target.value)} multiline minRows={2} sx={planFieldSx} />
            )}
            {film.kind === 'moment' && notes && (
                <Typography sx={{ color: '#cbd5e1', fontSize: '0.78rem' }}>{notes}</Typography>
            )}
            <Stack direction="row" spacing={0.75}>
                <Button size="small" variant="contained" disabled={!dirty} onClick={() => { void save(); }} sx={{ textTransform: 'none' }}>Save</Button>
                <Button size="small" disabled={!dirty} onClick={discard} sx={{ textTransform: 'none' }}>Cancel</Button>
            </Stack>
            {confirmFilmRemove ? (
                <Stack direction="row" spacing={0.75}>
                    <Button size="small" onClick={() => {
                        void (async () => {
                            try {
                                if (film.kind === 'beat') await instanceFilmsApi.beats.delete(film.usageId);
                                else await instanceFilmsApi.moments.delete(film.usageId);
                                await onRefresh();
                                onStatus('Removed from this film. The scheduled moment stayed.');
                            } catch {
                                onError('This film usage could not be removed.');
                            }
                        })();
                    }} sx={{ textTransform: 'none' }}>Remove from this film</Button>
                    <Button size="small" onClick={() => setConfirmFilmRemove(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
                </Stack>
            ) : (
                <Button size="small" onClick={() => setConfirmFilmRemove(true)} sx={{ textTransform: 'none', color: '#f59e0b', justifyContent: 'flex-start', px: 0 }}>Remove from this film</Button>
            )}
        </Stack>
    );
}

async function moveMoment(
    api: ReturnType<typeof useScheduleApi>,
    activity: PlanActivity,
    momentId: number,
    direction: -1 | 1,
    onRefresh: () => Promise<void>,
    onStatus: (value: string | null) => void,
    onError: (value: string | null) => void,
) {
    const ids = activity.moments.filter((moment) => !moment.removed).map((moment) => moment.id);
    const index = ids.indexOf(momentId);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(index, 1);
    next.splice(nextIndex, 0, moved);
    try {
        await api.moments.reorder(activity.id, next);
        await onRefresh();
        onStatus('Moment order saved.');
    } catch {
        onError('The moment order could not be saved.');
    }
}

function DayMembership({
    day,
    activity,
    kind,
    onRefresh,
    onStatus,
    onError,
}: {
    day: PlanDay;
    activity: PlanActivity;
    kind: 'people' | 'locations' | 'crew';
    onRefresh: () => Promise<void>;
    onStatus: (value: string | null) => void;
    onError: (value: string | null) => void;
}) {
    const api = useScheduleApi();
    const run = async (work: () => Promise<unknown>, message: string) => {
        try {
            await work();
            await onRefresh();
            onStatus(message);
        } catch {
            onError('That assignment could not be saved.');
        }
    };
    if (kind === 'people') {
        const assigned = new Set(activity.people.map((person) => person.subjectId).filter((id): id is number => id != null));
        const people = new Map<number, PlanPerson>();
        for (const item of day.activities) {
            for (const person of item.people) {
                if (person.subjectId != null && !people.has(person.subjectId)) people.set(person.subjectId, person);
            }
        }
        return (
            <Stack spacing={0.5} sx={{ mt: 1 }}>
                <Typography sx={{ color: '#64748b', fontSize: '0.75rem' }}>A group count stays one row. It is not a list of named people.</Typography>
                {[...people.values()].map((person) => {
                    const on = assigned.has(person.subjectId!);
                    return (
                        <Button key={person.subjectId} size="small" onClick={() => { void run(() => on ? api.subjects.unassignActivity(person.subjectId!, activity.id) : api.subjects.assignActivity(person.subjectId!, activity.id), on ? `${person.label} removed from ${activity.name}.` : `${person.label} included in ${activity.name}.`); }} sx={{ textTransform: 'none', justifyContent: 'flex-start' }}>
                            {on ? `Remove ${person.label}` : `Include ${person.label}`}
                        </Button>
                    );
                })}
            </Stack>
        );
    }
    if (kind === 'locations') {
        const assigned = new Set(activity.places.map((place) => place.slotId).filter((id): id is number => id != null));
        const places = new Map<number, PlanPlace>();
        for (const item of day.activities) {
            for (const place of item.places) {
                if (place.slotId != null && !places.has(place.slotId)) places.set(place.slotId, place);
            }
        }
        return (
            <Stack spacing={0.5} sx={{ mt: 1 }}>
                {[...places.values()].map((place) => {
                    const on = assigned.has(place.slotId!);
                    return (
                        <Button key={place.slotId} size="small" onClick={() => { void run(() => on ? api.locationSlots.unassignActivity(place.slotId!, activity.id) : api.locationSlots.assignActivity(place.slotId!, activity.id), on ? `${place.name} removed from ${activity.name}.` : `${place.name} assigned to ${activity.name}.`); }} sx={{ textTransform: 'none', justifyContent: 'flex-start' }}>
                            {on ? `Remove ${place.name}` : `Use ${place.name}`}
                        </Button>
                    );
                })}
            </Stack>
        );
    }
    const assigned = new Set(activity.crew.map((member) => member.slotId).filter((id): id is number => id != null));
    const crew = new Map<number, PlanCrewMember>();
    for (const member of day.crew) {
        if (member.slotId != null && !crew.has(member.slotId)) crew.set(member.slotId, member);
    }
    return (
        <Stack spacing={0.5} sx={{ mt: 1 }}>
            <Typography sx={{ color: '#64748b', fontSize: '0.75rem' }}>Rates and task costing stay in the costing tools.</Typography>
            {[...crew.values()].map((member) => {
                const on = assigned.has(member.slotId!);
                const label = member.person ? `${member.person} · ${member.role}` : member.role;
                return (
                    <Button key={member.slotId} size="small" onClick={() => { void run(() => on ? api.crewSlots.unassignActivity(member.slotId!, activity.id) : api.crewSlots.assignActivity(member.slotId!, activity.id), on ? `${label} removed from ${activity.name}.` : `${label} assigned to ${activity.name}.`); }} sx={{ textTransform: 'none', justifyContent: 'flex-start' }}>
                        {on ? `Remove ${label}` : `Assign ${label}`}
                    </Button>
                );
            })}
        </Stack>
    );
}

function GearDetail({ day, activity, item }: { day: PlanDay; activity: PlanActivity; item: PlanItem }) {
    const key = activity.gear.find((piece) => piece.id === item.id)?.key;
    const users = key ? day.activities.filter((candidate) => candidate.coverageSlots.includes(key)) : [];
    return (
        <Typography sx={{ color: '#94a3b8', fontSize: '0.8rem', mt: 1 }}>
            {item.label} is assigned to {users.map((user) => user.name).join(', ') || activity.name}.
            {users.length > 1 ? ' It is also used by another activity. That is an assignment, not a second copy of the day kit.' : ''}
        </Typography>
    );
}

function PlaceDetail({ day, item }: { day: PlanDay; item: PlanItem }) {
    const place = day.activities.flatMap((activity) => activity.places).find((candidate) => candidate.id === item.id);
    if (!place) return null;
    return (
        <Stack spacing={0.5} sx={{ mt: 1 }}>
            <Typography sx={{ color: '#94a3b8', fontSize: '0.8rem' }}>{place.status}{place.address ? ` · ${place.address}` : ''}</Typography>
            {place.notes && <Typography sx={{ color: '#cbd5e1', fontSize: '0.8rem' }}>{place.notes}</Typography>}
            <Typography sx={{ color: '#64748b', fontSize: '0.75rem' }}>
                {place.libraryId ? 'Researched venue details stay in the Locations library.' : 'No confirmed pin is shown for an unconfirmed or approximate place.'}
            </Typography>
            <Button href={place.libraryId ? `/locations/${place.libraryId}` : '/locations'} sx={{ textTransform: 'none', px: 0, justifyContent: 'flex-start' }}>
                Open in Locations
            </Button>
        </Stack>
    );
}

function AddMoment({
    activity,
    onCreated,
    onRefresh,
    onStatus,
    onError,
}: {
    activity: PlanActivity;
    onCreated: (id: number) => void;
    onRefresh: () => Promise<void>;
    onStatus: (value: string | null) => void;
    onError: (value: string | null) => void;
}) {
    const api = useScheduleApi();
    const [name, setName] = useState('');
    return (
        <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
            <TextField size="small" placeholder="Add a moment" value={name} onChange={(event) => setName(event.target.value)} sx={{ ...planFieldSx, flex: 1 }} />
            <Button size="small" disabled={!name.trim()} onClick={() => {
                void (async () => {
                    try {
                        const created = await api.moments.create(activity.id, { name: name.trim(), order_index: activity.moments.length });
                        setName('');
                        await onRefresh();
                        const id = created && typeof created === 'object' && 'id' in created ? Number(created.id) : null;
                        if (id) onCreated(id);
                        onStatus('Moment added.');
                    } catch {
                        onError('The moment could not be added.');
                    }
                })();
            }} sx={{ textTransform: 'none' }}>Add</Button>
        </Stack>
    );
}

async function runMoment(
    catalogue: boolean,
    momentId: number,
    action: 'remove' | 'restore',
    onRefresh: () => Promise<void>,
    onStatus: (value: string | null) => void,
    onError: (value: string | null) => void,
) {
    try {
        if (catalogue) {
            if (action === 'remove') await scheduleApi.packageActivityMoments.remove(momentId);
            else await scheduleApi.packageActivityMoments.restore(momentId);
        } else if (action === 'remove') await scheduleApi.instanceMoments.remove(momentId);
        else await scheduleApi.instanceMoments.restore(momentId);
        await onRefresh();
        onStatus(action === 'remove' ? 'Moment removed. Film edits were kept for review.' : 'Moment restored.');
    } catch {
        onError(action === 'remove' ? 'The moment could not be removed.' : 'The moment could not be restored.');
    }
}

function editorSeed(activity: PlanActivity | null, moment: PlanMoment | null, context: PlanContext, selected: PlanItem | null) {
    if (context === 'moments' && moment && selected) {
        return {
            kind: 'moment',
            name: moment.name,
            description: moment.description ?? '',
            duration: moment.durationSeconds ?? '',
            mode: moment.coverageMode,
            slots: moment.coverageMode === 'CUSTOM' ? moment.customSlots : [],
        };
    }
    return {
        kind: 'activity',
        name: activity?.name ?? '',
        description: activity?.description ?? '',
        start: activity?.startTime ?? '',
        end: activity?.endTime ?? '',
        durationMinutes: activity?.durationMinutes ?? '',
        sectionId: activity?.sectionId ?? '',
        slots: activity?.coverageSlots ?? [],
    };
}

function safeParse(value: string): Record<string, unknown> {
    try {
        const parsed = JSON.parse(value) as unknown;
        return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
    } catch {
        return {};
    }
}

function textOrNull(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function findMoment(day: PlanDay, itemId: string): PlanMoment | null {
    for (const activity of day.activities) {
        const moment = activity.moments.find((item) => `moment-${item.id}` === itemId);
        if (moment) return moment;
    }
    return null;
}

function slotOptions(day: PlanDay): Array<{ key: string; label: string }> {
    const keys = new Map<string, string>();
    for (const item of day.kit) keys.set(item.key, item.label);
    for (const activity of day.activities) {
        for (const slot of activity.coverageSlots) if (!keys.has(slot)) keys.set(slot, gearLabel(slot));
        for (const moment of activity.moments) for (const slot of moment.customSlots) if (!keys.has(slot)) keys.set(slot, gearLabel(slot));
    }
    return [...keys.entries()]
        .sort(([left], [right]) => left.localeCompare(right, undefined, { numeric: true }))
        .map(([key, label]) => ({ key, label }));
}

function emptyContext(context: PlanContext, scope: PlanScope): string {
    const where = scope === 'day' ? 'this day' : 'this activity';
    if (context === 'moments') return `No moments on ${where} yet.`;
    if (context === 'people') return `No people are assigned to ${where}.`;
    if (context === 'locations') return `No location is assigned to ${where}.`;
    if (context === 'equipment') return `No cameras or microphones are assigned to ${where}.`;
    if (context === 'crew') return `No crew roles are assigned to ${where}.`;
    return `No films use ${where} yet.`;
}

function contextLabel(context: PlanContext, selected: PlanItem | null): string {
    if (!selected) return 'Activity';
    return CONTEXTS.find((item) => item.id === context)?.label || 'Detail';
}

function dayButton(active: boolean) {
    return {
        ...planFocusSx,
        textTransform: 'none',
        color: active ? '#f8fafc' : '#94a3b8',
        border: '1px solid',
        borderColor: active ? '#3b82f6' : 'rgba(148,163,184,0.2)',
        bgcolor: active ? 'rgba(59,130,246,0.14)' : 'transparent',
    };
}

function scopeButton(active: boolean) {
    return { textTransform: 'none', color: active ? '#f8fafc' : '#94a3b8', fontWeight: active ? 700 : 500 };
}

interface RawBundle {
    days: unknown[];
    activities: unknown[];
    subjects: unknown[];
    locations: unknown[];
    crew: unknown[];
    films: unknown[];
}

interface FilmUsage {
    usageId: number;
    kind: 'moment' | 'beat' | 'audio';
    linkState: 'LINKED' | 'UNLINKED' | 'NEEDS_REVIEW';
    sceneId?: number;
    sceneName: string;
    treatment: string;
    filmId: number;
    filmName: string;
    musicName?: string | null;
    artist?: string | null;
    musicType?: string | null;
    musicScope?: 'moment' | 'scene' | null;
    notes?: string | null;
    durationSeconds?: number | null;
}

interface FilmPreview {
    films: FilmUsage[];
    relinkTargets: Array<{ id: number; name: string }>;
}

function uniquePeople(people: PlanPerson[]): PlanPerson[] {
    return [...new Map(people.map((person) => [person.id, person])).values()];
}
