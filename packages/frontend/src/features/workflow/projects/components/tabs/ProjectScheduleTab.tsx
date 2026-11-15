'use client';

import React, { useState, useCallback } from 'react';
import { Box } from '@mui/material';
import { InstanceScheduleEditor } from '@/features/workflow/scheduling/instance';
import { scheduleApi } from '@/features/workflow/scheduling/instance';
import ContentOverview from '@/features/content/films/components/ContentOverview';
import EventPlanSurface from '@/features/workflow/scheduling/components/event-plan/EventPlanSurface';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/shared/api/client';

interface ProjectScheduleTabProps {
    projectId: number;
    sourcePackageId?: number | null;
}

/**
 * Schedule tab for projects. Uses InstanceScheduleEditor with owner type 'project'.
 */
export function ProjectScheduleTab({ projectId, sourcePackageId }: ProjectScheduleTabProps) {
    const [syncing, setSyncing] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [toolsOpen, setToolsOpen] = useState(false);

    const handleSyncFromPackage = useCallback(async () => {
        if (!confirm('This will reset the schedule to match the original package. Any custom changes will be lost. Continue?')) return;
        try {
            setSyncing(true);
            await scheduleApi.syncFromPackage.project(projectId);
            setRefreshKey((k) => k + 1);
        } catch (err) {
            console.error('Sync from package failed:', err);
            alert('Failed to sync from package. Please try again.');
        } finally {
            setSyncing(false);
        }
    }, [projectId]);

    return (
        <Box>
            <EventPlanSurface
                key={`plan-${projectId}-${refreshKey}`}
                owner={{ type: 'project', id: projectId }}
                dateStatus="confirmed"
                onOpenTools={() => setToolsOpen((open) => !open)}
                toolsLabel={toolsOpen ? 'Hide costs, tasks and schedule tools' : 'Costs, tasks and schedule tools'}
            />
            <ProjectFilms projectId={projectId} />
            {toolsOpen && (
                <Box sx={{ mt: 2 }}>
                    <InstanceScheduleEditor
                        key={`schedule-${projectId}-${refreshKey}`}
                        owner={{ type: 'project', id: projectId }}
                        onSyncFromPackage={handleSyncFromPackage}
                        syncing={syncing}
                        sourcePackageId={sourcePackageId}
                    />
                </Box>
            )}
        </Box>
    );
}

function ProjectFilms({ projectId }: { projectId: number }) {
    const films = useQuery({
        queryKey: ['workflow', 'projects', projectId, 'content-overview'],
        queryFn: () => apiClient.get<unknown[]>(`/api/projects/${projectId}/package-snapshot/films`),
    });
    const rows = films.data ?? [];
    if (rows.length === 0) return null;
    return (
        <Box sx={{ mt: 2 }}>
            <ContentOverview films={rows} hrefFor={(film) => `/instance-films/${film.id}`} />
        </Box>
    );
}
