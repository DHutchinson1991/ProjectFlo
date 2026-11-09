import { apiClient } from '@/shared/api/client';

export interface WorkflowTemplateTask {
    id: number;
    workflow_template_id: number;
    task_library_id: number;
    phase: string;
    override_hours: number | string | null;
    override_assignee_role: string | null;
    order_index: number;
    is_active: boolean;
    task_library?: { id: number; name: string; effort_hours?: number | string | null; phase?: string };
}

export interface WorkflowTemplate {
    id: number;
    brand_id: number | null;
    name: string;
    description?: string | null;
    is_default: boolean;
    is_active: boolean;
    workflow_template_tasks?: WorkflowTemplateTask[];
}

export const workflowsApi = {
    getAll: () => apiClient.get<WorkflowTemplate[]>('/api/workflows'),
    getTasks: (id: number) => apiClient.get<{
        template: { id: number; name: string; is_default: boolean };
        tasks: WorkflowTemplateTask[];
    }>(`/api/workflows/${id}/tasks`),
    createFromLibrary: (brandId: number, name?: string) =>
        apiClient.post<WorkflowTemplate>('/api/workflows/from-library', { brand_id: brandId, name }),
    update: (id: number, data: { name?: string; is_default?: boolean; is_active?: boolean }) =>
        apiClient.patch<WorkflowTemplate>(`/api/workflows/${id}`, data),
    updateTask: (templateId: number, taskId: number, data: {
        override_hours?: number | null;
        override_assignee_role?: string | null;
        order_index?: number;
    }) => apiClient.patch<WorkflowTemplateTask>(`/api/workflows/${templateId}/tasks/${taskId}`, data),
    addTask: (templateId: number, taskLibraryId: number, orderIndex: number) =>
        apiClient.post<WorkflowTemplateTask>(`/api/workflows/${templateId}/tasks`, {
            task_library_id: taskLibraryId,
            order_index: orderIndex,
        }),
};
