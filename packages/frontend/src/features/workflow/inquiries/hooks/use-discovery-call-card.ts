import { useState, useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { calendarApi, type BackendCalendarEvent } from '@/features/workflow/calendar/api';
import { calendarQueryKeys } from '@/features/workflow/calendar/constants/query-keys';
import { useBrand } from '@/features/platform/brand';
import { useBrandTimezone } from '@/features/platform/brand/hooks/useBrandTimezone';
import { useMeetingSettings } from '@/features/platform/settings/hooks';
import { inquiriesApi } from '@/features/workflow/inquiries/api';
import type { Inquiry } from '@/features/workflow/inquiries/types';
import type { InquiryWizardSubmission } from '@/features/workflow/inquiry-wizard';
import { discoverySkipFromWorkflowStatus } from '@/features/workflow/inquiries/mappers/discovery-call-state';
import { mapMethodToMeetingType } from '@/shared/utils/meeting';
import { zonedWallTimeToUtc } from '@/shared/utils/zoned-wall-time';

interface UseDiscoveryCallCardArgs {
    inquiry: Inquiry;
    onRefresh?: () => void;
    submission?: InquiryWizardSubmission | null;
}

function padTime(time: string) {
    const [hour, minute] = time.split(':');
    return `${hour.padStart(2, '0')}:${(minute ?? '00').padStart(2, '0')}`;
}

function readableError(error: unknown, fallback: string) {
    const raw = error instanceof Error ? error.message : '';
    if (!raw || raw.startsWith('{') || raw.startsWith('[')) return fallback;
    return raw.length > 180 ? fallback : raw;
}

export function useDiscoveryCallCard({ inquiry, onRefresh, submission }: UseDiscoveryCallCardArgs) {
    const { currentBrand } = useBrand();
    const timeZone = useBrandTimezone();
    const queryClient = useQueryClient();
    const [rescheduleMode, setRescheduleMode] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [checkingSlot, setCheckingSlot] = useState(false);
    const [skipReason, setSkipReason] = useState('');
    const [skipOpen, setSkipOpen] = useState(false);

    const meetingsQueryKey = calendarQueryKeys.discoveryCallMeetings(currentBrand?.id, inquiry.id);

    const { data: meetings = [], isPending: meetingsLoading } = useQuery<BackendCalendarEvent[]>({
        queryKey: meetingsQueryKey,
        queryFn: async () => {
            const events = await calendarApi.getEvents();
            return events.filter(event => event.inquiry_id === inquiry.id && event.event_type === 'DISCOVERY_CALL');
        },
        enabled: !!currentBrand?.id && !!inquiry?.id,
    });

    const { data: meetingSettings = null, isPending: meetingSettingsLoading } = useMeetingSettings();

    const refreshMeetings = useCallback(async () => {
        await queryClient.invalidateQueries({ queryKey: meetingsQueryKey });
    }, [queryClient, meetingsQueryKey]);

    const createMeetingMutation = useMutation({
        mutationFn: (eventPayload: Parameters<typeof calendarApi.createEvent>[0]) => calendarApi.createEvent(eventPayload),
        onSuccess: refreshMeetings,
    });

    const updateMeetingMutation = useMutation({
        mutationFn: ({
            meetingId,
            payload,
        }: {
            meetingId: number;
            payload: Parameters<typeof calendarApi.updateEvent>[1];
        }) => calendarApi.updateEvent(meetingId, payload),
        onSuccess: refreshMeetings,
    });

    const deleteMeetingMutation = useMutation({
        mutationFn: (meetingId: number) => calendarApi.deleteEvent(meetingId),
        onSuccess: refreshMeetings,
    });

    const skipMutation = useMutation({
        mutationFn: (reason: string) => inquiriesApi.skipDiscoveryCall(inquiry.id, reason),
        onSuccess: async () => {
            setSkipOpen(false);
            setSkipReason('');
            setActionError(null);
            if (onRefresh) onRefresh();
        },
    });

    const isLoading =
        meetingsLoading ||
        meetingSettingsLoading ||
        checkingSlot ||
        createMeetingMutation.isPending ||
        updateMeetingMutation.isPending ||
        deleteMeetingMutation.isPending ||
        skipMutation.isPending;

    const contactName = inquiry?.contact?.full_name || inquiry?.contact?.first_name || '';
    const defaultTitle = contactName ? `${contactName} - Discovery Call` : 'Discovery Call';
    const defaultDescription = meetingSettings?.description || '';
    const defaultMeetingUrl = meetingSettings?.google_meet_link || '';
    const defaultDuration = meetingSettings?.duration_minutes ?? 20;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const submissionResponses = (submission?.responses ?? {}) as Record<string, any>;
    const callInterest = submissionResponses.discovery_call_interest;
    const reqMethod = submissionResponses.discovery_call_method;
    const reqDate = submissionResponses.discovery_call_date;
    const reqTime = submissionResponses.discovery_call_time;
    const wantsCall = callInterest === 'yes';
    const declinedCall = callInterest === 'no';
    const discoverySkip = discoverySkipFromWorkflowStatus(inquiry.workflow_status);
    const hasMeetingScheduled = meetings.length > 0;
    const isSpecificSlot = !!(reqDate && reqTime && /^\d{1,2}:\d{2}$/.test(reqTime));
    const showClientBookedState = isSpecificSlot && !hasMeetingScheduled && !discoverySkip;

    const latestMeeting = meetings[0] as BackendCalendarEvent | undefined;
    const isConfirmed = latestMeeting?.is_confirmed === true;

    const slotRange = (date: string, time: string) => {
        const startDate = zonedWallTimeToUtc(date, padTime(time), timeZone);
        const endDate = new Date(startDate.getTime() + defaultDuration * 60 * 1000);
        return { startDate, endDate };
    };

    const createEvent = async (date: string, time: string, confirmed: boolean, crewMemberId?: number) => {
        if (!crewMemberId) {
            setActionError('That slot has no crew assigned. Pick another time.');
            return;
        }
        try {
            const { startDate, endDate } = slotRange(date, time);
            const meetingType = mapMethodToMeetingType(reqMethod) || 'VIDEO_CALL';

            await createMeetingMutation.mutateAsync({
                title: defaultTitle,
                start_time: startDate.toISOString(),
                end_time: endDate.toISOString(),
                event_type: 'DISCOVERY_CALL',
                meeting_type: meetingType,
                meeting_url: defaultMeetingUrl || undefined,
                description: defaultDescription,
                inquiry_id: inquiry.id,
                crew_id: crewMemberId,
                is_confirmed: confirmed,
            });
            setActionError(null);
            setRescheduleMode(false);
            if (onRefresh) onRefresh();
        } catch (error) {
            setActionError(readableError(error, 'Could not schedule the discovery call.'));
        }
    };

    const handleConfirmClientSlot = async () => {
        setActionError(null);
        if (!currentBrand?.id || !reqDate || !reqTime) {
            setActionError('Choose an open time before confirming.');
            return;
        }
        setCheckingSlot(true);
        try {
            const res = await calendarApi.getDiscoveryCallSlots(currentBrand.id, reqDate);
            const wanted = padTime(reqTime);
            const slot = (res.slots || []).find((item) => item.time === wanted && item.available && item.crew_id);
            if (!slot?.crew_id) {
                setActionError('That time is no longer open. Pick another slot.');
                return;
            }
            await createEvent(reqDate, wanted, true, slot.crew_id);
        } catch (error) {
            setActionError(readableError(error, 'Could not confirm the discovery call.'));
        } finally {
            setCheckingSlot(false);
        }
    };

    const handleRescheduleSelect = async (date: string, time: string, crewMemberId?: number) => {
        setActionError(null);
        if (!crewMemberId) {
            setActionError('That slot has no crew assigned. Pick another time.');
            return;
        }
        if (!latestMeeting) {
            await createEvent(date, time, true, crewMemberId);
            return;
        }
        try {
            const { startDate, endDate } = slotRange(date, time);
            await updateMeetingMutation.mutateAsync({
                meetingId: latestMeeting.id,
                payload: {
                    start_time: startDate.toISOString(),
                    end_time: endDate.toISOString(),
                    crew_id: crewMemberId,
                    meeting_type: mapMethodToMeetingType(reqMethod) || latestMeeting.meeting_type,
                },
            });
            setActionError(null);
            setRescheduleMode(false);
            if (onRefresh) onRefresh();
        } catch (error) {
            setActionError(readableError(error, 'Could not reschedule the discovery call.'));
        }
    };

    const handleScheduleViaSlots = (date: string, time: string, crewMemberId?: number) => {
        setActionError(null);
        void createEvent(date, time, false, crewMemberId);
    };

    const handleToggleConfirm = async (meeting: BackendCalendarEvent) => {
        try {
            await updateMeetingMutation.mutateAsync({
                meetingId: meeting.id,
                payload: { is_confirmed: !meeting.is_confirmed },
            });
            setActionError(null);
            if (onRefresh) onRefresh();
        } catch (error) {
            setActionError(readableError(error, 'Could not update the discovery call.'));
        }
    };

    const handleDeleteMeeting = async (meetingId: number) => {
        try {
            await deleteMeetingMutation.mutateAsync(meetingId);
            setActionError(null);
            if (onRefresh) onRefresh();
        } catch (error) {
            setActionError(readableError(error, 'Could not remove the discovery call.'));
        }
    };

    const handleSkipDiscovery = async () => {
        const reason = skipReason.trim();
        if (!reason) {
            setActionError('Enter a reason before skipping discovery.');
            return;
        }
        try {
            await skipMutation.mutateAsync(reason);
        } catch (error) {
            setActionError(readableError(error, 'Could not skip discovery.'));
        }
    };

    return {
        meetings,
        meetingSettings,
        currentBrand,
        rescheduleMode,
        setRescheduleMode,
        isLoading,
        actionError,
        hasMeetingScheduled,
        showClientBookedState,
        latestMeeting,
        isConfirmed,
        wantsCall,
        declinedCall,
        discoverySkip,
        skipOpen,
        setSkipOpen,
        skipReason,
        setSkipReason,
        handleSkipDiscovery,
        defaultDuration,
        reqMethod,
        reqDate,
        reqTime,
        handleConfirmClientSlot,
        handleRescheduleSelect,
        handleScheduleViaSlots,
        handleToggleConfirm,
        handleDeleteMeeting,
        createEvent,
    };
}
