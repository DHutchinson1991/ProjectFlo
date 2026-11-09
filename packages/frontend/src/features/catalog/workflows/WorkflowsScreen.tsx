'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, MenuItem, Switch, TextField, Typography } from '@mui/material';
import {
    DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import { useBrand } from '@/features/platform/brand';
import { jobRolesApi } from '@/features/workflow/crew/api';
import { taskLibraryApi } from '@/features/catalog/task-library/api';
import type { JobRole, TaskLibrary } from '@/features/catalog/task-library/types';
import { workflowsApi, type WorkflowTemplate, type WorkflowTemplateTask } from './api/workflows.api';

function SortableWorkflowTask({
    task,
    roles,
    onHours,
    onRole,
}: {
    task: WorkflowTemplateTask;
    roles: JobRole[];
    onHours: (task: WorkflowTemplateTask, hours: string) => void;
    onRole: (task: WorkflowTemplateTask, roleId: string) => void;
}) {
    const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: task.id });
    const libraryHours = task.task_library?.effort_hours != null ? String(task.task_library.effort_hours) : '';
    return (
        <Box
            ref={setNodeRef}
            style={{ transform: CSS.Transform.toString(transform), transition }}
            sx={{
                display: 'grid',
                gridTemplateColumns: '28px minmax(160px, 1fr) 90px 180px',
                gap: 1,
                alignItems: 'center',
                py: 0.75,
                borderBottom: '1px solid rgba(255,255,255,0.06)',
            }}
        >
            <Box {...attributes} {...listeners} sx={{ cursor: 'grab', color: '#64748b', display: 'flex' }}>
                <DragIndicatorIcon sx={{ fontSize: 16 }} />
            </Box>
            <Box>
                <Typography sx={{ fontSize: '0.8rem', color: '#e2e8f0' }}>{task.task_library?.name || 'Task'}</Typography>
                <Typography sx={{ fontSize: '0.65rem', color: '#64748b' }}>{task.phase.replace(/_/g, ' ')}</Typography>
            </Box>
            <TextField
                size="small"
                placeholder={libraryHours || 'Hours'}
                defaultValue={task.override_hours ?? ''}
                key={`${task.id}-${task.override_hours ?? ''}`}
                onBlur={(event) => onHours(task, event.target.value)}
                sx={{ '& .MuiInputBase-input': { fontSize: '0.75rem', color: '#e2e8f0', py: 0.6 } }}
            />
            <TextField
                select
                size="small"
                value={task.override_assignee_role ?? ''}
                onChange={(event) => onRole(task, event.target.value)}
                SelectProps={{ displayEmpty: true }}
                sx={{ '& .MuiInputBase-input': { fontSize: '0.75rem', color: '#e2e8f0', py: 0.6 } }}
            >
                <MenuItem value="">Library role</MenuItem>
                {roles.filter((role) => role.is_active !== false).map((role) => (
                    <MenuItem key={role.id} value={String(role.id)}>{role.display_name || role.name}</MenuItem>
                ))}
            </TextField>
        </Box>
    );
}

export function WorkflowsScreen() {
    const { currentBrand } = useBrand();
    const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [tasks, setTasks] = useState<WorkflowTemplateTask[]>([]);
    const [roles, setRoles] = useState<JobRole[]>([]);
    const [library, setLibrary] = useState<TaskLibrary[]>([]);
    const [addTaskId, setAddTaskId] = useState<number | ''>('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

    const loadTemplates = useCallback(async () => {
        const rows = await workflowsApi.getAll();
        setTemplates(rows);
        setSelectedId((current) => current ?? rows.find((row) => row.is_default)?.id ?? rows[0]?.id ?? null);
    }, []);

    const loadTasks = useCallback(async (templateId: number) => {
        const result = await workflowsApi.getTasks(templateId);
        setTasks([...result.tasks].sort((a, b) => a.order_index - b.order_index));
    }, []);

    useEffect(() => {
        if (!currentBrand?.id) return;
        let cancelled = false;
        setBusy(true);
        Promise.all([loadTemplates(), jobRolesApi.getAll(), taskLibraryApi.getAll({ is_active: true })])
            .then(([, roleRows, libraryRows]) => {
                if (cancelled) return;
                setRoles(Array.isArray(roleRows) ? roleRows : []);
                const rows = Array.isArray(libraryRows) ? libraryRows : (libraryRows as { tasks?: TaskLibrary[] }).tasks ?? [];
                setLibrary(rows.filter((task) => task.is_active !== false));
            })
            .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load workflows'); })
            .finally(() => { if (!cancelled) setBusy(false); });
        return () => { cancelled = true; };
    }, [currentBrand?.id, loadTemplates]);

    useEffect(() => {
        if (!selectedId) return;
        loadTasks(selectedId).catch((err) => setError(err instanceof Error ? err.message : 'Failed to load tasks'));
    }, [selectedId, loadTasks]);

    const selected = templates.find((template) => template.id === selectedId) ?? null;

    const createFirst = async () => {
        if (!currentBrand?.id) return;
        setBusy(true);
        setError(null);
        try {
            const created = await workflowsApi.createFromLibrary(currentBrand.id, 'Default workflow');
            await loadTemplates();
            setSelectedId(created.id);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create workflow');
        } finally {
            setBusy(false);
        }
    };

    const onDragEnd = async (event: DragEndEvent) => {
        if (!selectedId || !event.over || event.active.id === event.over.id) return;
        const oldIndex = tasks.findIndex((task) => task.id === event.active.id);
        const newIndex = tasks.findIndex((task) => task.id === event.over?.id);
        if (oldIndex < 0 || newIndex < 0) return;
        const next = arrayMove(tasks, oldIndex, newIndex).map((task, index) => ({ ...task, order_index: index }));
        setTasks(next);
        await Promise.all(next.map((task) => workflowsApi.updateTask(selectedId, task.id, { order_index: task.order_index })));
    };

    return (
        <Box sx={{ p: 3, maxWidth: 920 }}>
            <Typography sx={{ fontSize: '1.25rem', fontWeight: 800, color: '#e2e8f0', mb: 0.5 }}>Workflows</Typography>
            <Typography sx={{ fontSize: '0.8rem', color: '#94a3b8', mb: 2 }}>
                One default template prices the next package. Tasks stay in the library order until you override hours or role.
            </Typography>
            {error && <Typography sx={{ color: '#f87171', fontSize: '0.8rem', mb: 1 }}>{error}</Typography>}
            {templates.length === 0 ? (
                <Button variant="contained" disabled={busy || !currentBrand?.id} onClick={createFirst}>
                    Create from task library
                </Button>
            ) : (
                <>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                        <TextField
                            select
                            size="small"
                            value={selectedId ?? ''}
                            onChange={(event) => setSelectedId(Number(event.target.value))}
                            sx={{ minWidth: 240, '& .MuiInputBase-input': { color: '#e2e8f0' } }}
                        >
                            {templates.map((template) => (
                                <MenuItem key={template.id} value={template.id}>
                                    {template.name}{template.is_default ? ' · default' : ''}
                                </MenuItem>
                            ))}
                        </TextField>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography sx={{ fontSize: '0.75rem', color: '#94a3b8' }}>Brand default</Typography>
                            <Switch
                                checked={!!selected?.is_default}
                                disabled={!selected || busy}
                                onChange={async (event) => {
                                    if (!selected) return;
                                    await workflowsApi.update(selected.id, { is_default: event.target.checked });
                                    await loadTemplates();
                                }}
                            />
                        </Box>
                    </Box>
                    <Box sx={{ display: 'grid', gridTemplateColumns: '28px minmax(160px, 1fr) 90px 180px', gap: 1, mb: 0.5 }}>
                        <span />
                        <Typography sx={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 700 }}>TASK</Typography>
                        <Typography sx={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 700 }}>HOURS</Typography>
                        <Typography sx={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 700 }}>ROLE</Typography>
                    </Box>
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                        <SortableContext items={tasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
                            {tasks.map((task) => (
                                <SortableWorkflowTask
                                    key={task.id}
                                    task={task}
                                    roles={roles}
                                    onHours={async (row, value) => {
                                        if (!selectedId) return;
                                        const trimmed = value.trim();
                                        const hours = trimmed === '' ? null : Number(trimmed);
                                        if (hours !== null && Number.isNaN(hours)) return;
                                        await workflowsApi.updateTask(selectedId, row.id, { override_hours: hours });
                                        setTasks((current) => current.map((item) => item.id === row.id ? { ...item, override_hours: hours } : item));
                                    }}
                                    onRole={async (row, roleId) => {
                                        if (!selectedId) return;
                                        const next = roleId || null;
                                        await workflowsApi.updateTask(selectedId, row.id, { override_assignee_role: next });
                                        setTasks((current) => current.map((item) => item.id === row.id ? { ...item, override_assignee_role: next } : item));
                                    }}
                                />
                            ))}
                        </SortableContext>
                    </DndContext>
                    <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
                        <TextField
                            select
                            size="small"
                            value={addTaskId}
                            onChange={(event) => setAddTaskId(event.target.value === '' ? '' : Number(event.target.value))}
                            SelectProps={{ displayEmpty: true }}
                            sx={{ minWidth: 260, '& .MuiInputBase-input': { color: '#e2e8f0', fontSize: '0.8rem' } }}
                        >
                            <MenuItem value="">Add a library task</MenuItem>
                            {library.filter((task) => !tasks.some((row) => row.task_library_id === task.id)).map((task) => (
                                <MenuItem key={task.id} value={task.id}>{task.name}</MenuItem>
                            ))}
                        </TextField>
                        <Button
                            disabled={addTaskId === '' || !selectedId}
                            onClick={async () => {
                                if (!selectedId || addTaskId === '') return;
                                await workflowsApi.addTask(selectedId, addTaskId, tasks.length);
                                setAddTaskId('');
                                await loadTasks(selectedId);
                            }}
                        >
                            Add
                        </Button>
                    </Box>
                </>
            )}
        </Box>
    );
}
