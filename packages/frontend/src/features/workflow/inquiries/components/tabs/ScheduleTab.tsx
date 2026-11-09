'use client';

import React, { useState, useCallback } from 'react';
import { InstanceScheduleEditor } from '@/features/workflow/scheduling/instance';
import { scheduleApi } from '@/features/workflow/scheduling/instance';

interface ScheduleTabProps {
    inquiryId: number;
    /** Booked project that now owns the schedule. */
    projectId?: number | null;
    /** Source package ID for task auto-gen preview */
    sourcePackageId?: number | null;
}

export default function ScheduleTab({ inquiryId, projectId, sourcePackageId }: ScheduleTabProps) {
    const [syncing, setSyncing] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const owner = projectId
        ? { type: 'project' as const, id: projectId }
        : { type: 'inquiry' as const, id: inquiryId };

    const handleSyncFromPackage = useCallback(async () => {
        if (!confirm('This will reset the schedule to match the original package. Any custom changes will be lost. Continue?')) return;
        try {
            setSyncing(true);
            if (projectId) await scheduleApi.syncFromPackage.project(projectId);
            else await scheduleApi.syncFromPackage.inquiry(inquiryId);
            setRefreshKey(k => k + 1);
        } catch (err) {
            console.error('Sync from package failed:', err);
            alert('Failed to sync from package. Please try again.');
        } finally {
            setSyncing(false);
        }
    }, [inquiryId, projectId]);

    return (
        <InstanceScheduleEditor
            key={`schedule-${owner.type}-${owner.id}-${refreshKey}`}
            owner={owner}
            onSyncFromPackage={handleSyncFromPackage}
            syncing={syncing}
            sourcePackageId={sourcePackageId}
        />
    );
}
