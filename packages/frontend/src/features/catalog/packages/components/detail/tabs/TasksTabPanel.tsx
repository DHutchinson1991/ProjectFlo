'use client';

import React from 'react';
import { Box } from '@mui/material';
import { TasksCard } from '../cards';
import { tabPanelPadding } from '../detail-tokens';
import type { TaskAutoGenerationPreview } from '@/features/catalog/task-library/types';

export interface TasksTabPanelProps {
    packageId: number | null;
    safeBrandId: number | undefined;
    workflowTemplateId?: number | null;
    onTemplateChange?: (templateId: number | null) => void;
    onPreview?: (preview: TaskAutoGenerationPreview) => void;
}

export function TasksTabPanel({ packageId, safeBrandId, workflowTemplateId, onTemplateChange, onPreview }: TasksTabPanelProps) {
    return (
        <Box sx={tabPanelPadding}>
            {safeBrandId && packageId && (
                <TasksCard
                    packageId={packageId}
                    brandId={safeBrandId}
                    workflowTemplateId={workflowTemplateId}
                    onTemplateChange={onTemplateChange}
                    onPreview={onPreview}
                />
            )}
        </Box>
    );
}
