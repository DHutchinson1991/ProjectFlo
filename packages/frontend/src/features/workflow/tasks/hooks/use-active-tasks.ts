"use client";

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { userAccountsApi } from '@/features/workflow/crew/api';
import type { ActiveTask } from '@/features/workflow/tasks/types';
import { taskLibraryApi } from '@/features/catalog/task-library';
import { activeTasksApi } from '../api';
import { groupTasks } from '../utils/group-tasks';
import { getNavigationUrl } from '../utils/task-display-utils';
import type { GroupMode } from '../constants';
import { useBrand } from '@/features/platform/brand';
import { useAuth } from '@/features/platform/auth';
import { activeTasksKey, ACTIVE_TASKS_STALE_MS } from './active-tasks-key';

export function useActiveTasks() {
    const router = useRouter();
    const { currentBrand } = useBrand();
    const { isAuthenticated, isLoading: authLoading } = useAuth();
    const timezone = currentBrand?.timezone ?? 'UTC';
    const queryClient = useQueryClient();
    const brandId = currentBrand?.id ?? 0;
    const tasksQuery = useQuery({
        queryKey: activeTasksKey(brandId),
        queryFn: () => activeTasksApi.getAll(),
        enabled: !!currentBrand?.id && isAuthenticated && !authLoading,
        staleTime: ACTIVE_TASKS_STALE_MS,
    });
    const crewQuery = useQuery({
        queryKey: ['userAccounts', brandId],
        queryFn: () => userAccountsApi.getAll(),
        enabled: !!currentBrand?.id && isAuthenticated && !authLoading,
        staleTime: ACTIVE_TASKS_STALE_MS,
    });
    const tasks = tasksQuery.data ?? [];
    const crew = crewQuery.data ?? [];
    const loading = (tasksQuery.isLoading || crewQuery.isLoading) && tasks.length === 0;
    const [syncError, setSyncError] = useState<string | null>(null);
    const error = syncError
        ?? (tasksQuery.error instanceof Error
            ? tasksQuery.error.message
            : tasksQuery.error
                ? 'Failed to load tasks'
                : null);
    const [syncing, setSyncing] = useState(false);

    const setTasks = useCallback((updater: (prev: ActiveTask[]) => ActiveTask[]) => {
        queryClient.setQueryData<ActiveTask[]>(activeTasksKey(brandId), (prev) => updater(prev ?? []));
    }, [queryClient, brandId]);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('active');
    const [sourceFilter, setSourceFilter] = useState('all');
    const [groupMode, setGroupMode] = useState<GroupMode>('project');
    const [showAuto, setShowAuto] = useState(true);

    useEffect(() => {
        const stored = localStorage.getItem('pfo_tasks_show_auto');
        if (stored !== null) setShowAuto(stored === 'true');
    }, []);

    const loadTasks = useCallback(async () => {
        await Promise.all([
            queryClient.refetchQueries({ queryKey: activeTasksKey(brandId) }),
            queryClient.refetchQueries({ queryKey: ['userAccounts', brandId] }),
        ]);
    }, [queryClient, brandId]);

    const handleSyncCrewFromLibrary = useCallback(async () => {
        try {
            setSyncing(true);
            await taskLibraryApi.syncCrew();
            setSyncError(null);
            await loadTasks();
        } catch (err) {
            setSyncError(err instanceof Error ? err.message : 'Sync failed');
        } finally {
            setSyncing(false);
        }
    }, [loadTasks]);

    const handleAssign = useCallback(async (taskId: number, source: 'inquiry' | 'project', assigneeId: number | null, taskKind: 'task' | 'subtask' = 'task') => {
        if (taskKind === 'subtask') return;
        const selectedCrew = assigneeId ? crew.find(c => c.id === assigneeId) : null;
        const newAssignee = selectedCrew ? { id: selectedCrew.id, name: selectedCrew.full_name, email: selectedCrew.email } : null;
        setTasks(prev => prev.map(t => t.id === taskId && t.source === source ? { ...t, assignee: newAssignee } : t));
        try { await activeTasksApi.assign(taskId, source, assigneeId, taskKind); } catch { loadTasks(); }
    }, [crew, loadTasks, setTasks]);

    const handleNavigateToTask = useCallback((task: ActiveTask) => {
        const url = getNavigationUrl(task);
        if (url) router.push(url);
    }, [router]);

    const handleToggle = useCallback(async (task: ActiveTask) => {
        if (task.is_auto_only || task.is_task_group) return;
        const newStatus = task.status === 'Completed' ? 'To_Do' : 'Completed';
        setTasks(prev => {
            let updated = prev.map(t =>
                t.id === task.id && t.source === task.source
                    ? { ...t, status: newStatus, completed_at: newStatus === 'Completed' ? new Date().toISOString() : null }
                    : t
            );
            if (task.task_kind === 'subtask' && task.subtask_parent_id) {
                const siblings = updated.filter(t => t.subtask_parent_id === task.subtask_parent_id);
                const allDone = siblings.every(t => t.status === 'Completed');
                updated = updated.map(t =>
                    t.id === task.subtask_parent_id && t.source === task.source
                        ? { ...t, status: allDone ? 'Completed' : 'To_Do', completed_at: allDone ? new Date().toISOString() : null } : t
                );
            } else if (task.parent_task_id) {
                const siblings = updated.filter(t => t.parent_task_id === task.parent_task_id && !t.is_task_group && t.task_kind !== 'subtask');
                const allDone = siblings.every(t => t.status === 'Completed');
                updated = updated.map(t =>
                    t.id === task.parent_task_id && t.source === task.source
                        ? { ...t, status: allDone ? 'Completed' : 'To_Do', completed_at: allDone ? new Date().toISOString() : null } : t
                );
            }
            return updated;
        });
        try { await activeTasksApi.toggle(task.id, task.source, task.task_kind ?? 'task'); } catch { loadTasks(); }
    }, [loadTasks]);

    const handleShowAutoToggle = useCallback(() => {
        const next = !showAuto;
        setShowAuto(next);
        localStorage.setItem('pfo_tasks_show_auto', String(next));
    }, [showAuto]);

    const filteredTasks = useMemo(() => tasks.filter(t => {
        if (t.task_kind === 'subtask') return true;
        if (!showAuto && t.is_auto_only) return false;
        if (statusFilter === 'active' && (t.status === 'Completed' || t.status === 'Archived')) return false;
        if (statusFilter !== 'active' && statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (sourceFilter !== 'all' && t.source !== sourceFilter) return false;
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            return (
                t.name.toLowerCase().includes(q) || t.context_label.toLowerCase().includes(q) ||
                t.assignee?.name.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q) ||
                t.phase.toLowerCase().replace(/_/g, ' ').includes(q)
            );
        }
        return true;
    }), [tasks, statusFilter, sourceFilter, searchQuery, showAuto]);

    const groups = useMemo(() => groupTasks(filteredTasks, groupMode, timezone), [filteredTasks, groupMode, timezone]);

    return {
        tasks, crew, loading, syncing, error,
        searchQuery, statusFilter, sourceFilter, groupMode, showAuto,
        filteredTasks, groups,
        setSearchQuery, setStatusFilter, setSourceFilter, setGroupMode,
        loadTasks, handleSyncCrewFromLibrary, handleAssign, handleNavigateToTask, handleToggle, handleShowAutoToggle,
    };
}
