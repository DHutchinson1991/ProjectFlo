"use client";

import { useCallback, useMemo } from 'react';
import type { CalendarTask, CalendarFilters } from '@/features/workflow/calendar/types/calendar-types';
import { useCalendarEvents, useCalendarTasks } from '@/features/workflow/calendar/hooks/use-calendar';
import { useCrew } from '@/features/workflow/calendar/hooks/use-crew-members';
import {
    searchTasks,
    getUpcomingDeadlines,
    getOverdueTasks,
    getCompletionRate,
} from '@/features/workflow/calendar/utils/calendar-event-helpers';
import { calendarApi, formatDateForApi } from '@/features/workflow/calendar/api';
import { projectsApi } from '@/features/workflow/projects/api';
import type { EventFormData } from '@/features/workflow/calendar/components/EventModal';
import { useCalendarViewState } from './use-calendar-view-state';
import { useCalendarEventModal } from './use-calendar-event-modal';
import { useCalendarAddDialog } from './use-calendar-add-dialog';

export type { EventFormData };

export function useCalendarPage() {
    const viewState = useCalendarViewState();
    const { currentView, bumpRefreshKey } = viewState;
    const viewTypeForHook = currentView.type === 'agenda' ? 'month' : currentView.type;

    const {
        events,
        loading: eventsLoading,
        error: eventsError,
        createEvent: apiCreateEvent,
        updateEvent: apiUpdateEvent,
        deleteEvent: apiDeleteEvent,
        refreshEvents,
    } = useCalendarEvents(currentView.date, viewTypeForHook);

    const { tasks: apiTasks, refreshTasks } = useCalendarTasks(currentView.date, viewTypeForHook);

    const { crew, currentUserCrew, loading: crewLoading, error: crewError } =
        useCrew();

    const eventModal = useCalendarEventModal({
        apiCreateEvent,
        apiUpdateEvent,
        apiDeleteEvent,
        refreshEvents,
    });

    const addDialog = useCalendarAddDialog({
        apiCreateEvent,
        refreshEvents,
        bumpRefreshKey,
        currentUserCrew,
    });

    const filters: CalendarFilters = {
        projects: [],
        eventTypes: [],
        taskTypes: [],
        priorities: [],
        assignees: [],
        showCompleted: true,
        searchTerm: '',
    };

    const filteredTasks = useMemo(() => {
        let filtered = apiTasks;
        if (filters.searchTerm) filtered = searchTasks(filtered, filters.searchTerm);
        if (!filters.showCompleted) filtered = filtered.filter(t => !t.completed);
        if (filters.projects.length > 0) filtered = filtered.filter(t => t.project && filters.projects.includes(t.project.id));
        if (filters.taskTypes.length > 0) filtered = filtered.filter(t => filters.taskTypes.includes(t.type));
        if (filters.priorities.length > 0) filtered = filtered.filter(t => filters.priorities.includes(t.priority));
        if (filters.assignees.length > 0) filtered = filtered.filter(t => t.assignee && filters.assignees.includes(t.assignee.id));
        return filtered;
    }, [apiTasks, filters]);

    const stats = useMemo(() => {
        const deadlines = getUpcomingDeadlines([], filteredTasks, 7);
        const overdue = getOverdueTasks(filteredTasks);
        const completion = getCompletionRate(filteredTasks);
        return {
            totalEvents: 0,
            totalTasks: filteredTasks.length,
            upcomingDeadlines: deadlines.length,
            overdueTasks: overdue.length,
            completionRate: completion,
        };
    }, [filteredTasks]);

    const handleEventDragUpdate = useCallback(
        async (eventId: string, updateData: { start: Date; end: Date }) => {
            const currentEvent = events.find(e => e.id === eventId);
            if (!currentEvent) return;
            try {
                if (currentEvent.sourceEventType === 'WEDDING_DAY' && currentEvent.project?.id) {
                    await projectsApi.update(Number(currentEvent.project.id), {
                        wedding_date: formatDateForApi(updateData.start),
                    });
                    await Promise.all([refreshEvents(), refreshTasks()]);
                    return;
                }
                await apiUpdateEvent(eventId, {
                    title: currentEvent.title,
                    description: currentEvent.description || '',
                    start: updateData.start,
                    end: updateData.end,
                    allDay: currentEvent.allDay || false,
                    type: currentEvent.type,
                    priority: currentEvent.priority,
                    assignee: currentEvent.assignee || undefined,
                    project: currentEvent.project || undefined,
                    location: currentEvent.location || '',
                });
            } catch {
                refreshEvents();
            }
        },
        [events, apiUpdateEvent, refreshEvents, refreshTasks],
    );

    const handleTaskClick = useCallback(async (task: CalendarTask) => {
        const match = /^(inquiry|project)-task-(\d+)$/.exec(task.id);
        if (!match) return;
        try {
            await calendarApi.toggleTask(Number(match[2]), match[1] as 'inquiry' | 'project');
            await refreshTasks();
        } catch {
            await refreshTasks();
        }
    }, [refreshTasks]);

    return {
        ...viewState,
        events,
        eventsLoading,
        eventsError,
        filteredTasks,
        stats,
        crew,
        currentUserCrew,
        crewLoading,
        crewError,
        ...addDialog,
        ...eventModal,
        handleEventDragUpdate,
        handleTaskClick,
    };
}
