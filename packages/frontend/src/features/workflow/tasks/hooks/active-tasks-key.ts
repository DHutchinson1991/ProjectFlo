export const activeTasksKey = (brandId: number) => ["calendar", "active-tasks", brandId] as const;

export const ACTIVE_TASKS_STALE_MS = 5 * 60 * 1000;
