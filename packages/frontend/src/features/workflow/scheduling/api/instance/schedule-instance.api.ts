import type { ApiClient } from '@/shared/api/client';

// ─── Project + Inquiry Schedule CRUD API ─────────────────────────────────────

export function createScheduleInstanceApi(client: ApiClient) {
    return {
        projectEventDays: {
            getAll: (projectId: number): Promise<any[]> =>
                client.get(`/api/schedule/projects/${projectId}/event-days`),
            create: (projectId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/projects/${projectId}/event-days`, data),
            update: (eventDayId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/projects/event-days/${eventDayId}`, data),
            delete: (eventDayId: number): Promise<void> =>
                client.delete(`/api/schedule/projects/event-days/${eventDayId}`),
        },

        projectSections: {
            list: (projectId: number, projectEventDayId: number): Promise<Array<{ id: number; name: string; order_index: number; color?: string | null }>> =>
                client.get(`/api/schedule/projects/${projectId}/event-days/${projectEventDayId}/sections`),
            create: (projectId: number, projectEventDayId: number, data: { name: string; color?: string; order_index?: number }): Promise<{ id: number; name: string; order_index: number }> =>
                client.post(`/api/schedule/projects/${projectId}/event-days/${projectEventDayId}/sections`, data),
            update: (sectionId: number, data: { name?: string; order_index?: number; color?: string | null }): Promise<{ id: number }> =>
                client.patch(`/api/schedule/projects/sections/${sectionId}`, data),
            remove: (sectionId: number): Promise<{ id: number; activitiesRetained: number }> =>
                client.delete(`/api/schedule/projects/sections/${sectionId}`),
        },

        projectActivities: {
            getByDay: (projectId: number, projectEventDayId: number): Promise<any[]> =>
                client.get(`/api/schedule/projects/${projectId}/activities/${projectEventDayId}`),
            create: (projectId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/projects/${projectId}/activities`, data),
            update: (activityId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/projects/activities/${activityId}`, data),
            delete: (activityId: number): Promise<void> =>
                client.delete(`/api/schedule/projects/activities/${activityId}`),
            setCoverage: (activityId: number, slots: string[]): Promise<any> =>
                client.post(`/api/schedule/instance/activities/${activityId}/coverage`, { slots }),
        },

        projectFilms: {
            getAll: (projectId: number): Promise<any[]> =>
                client.get(`/api/schedule/projects/${projectId}/films`),
            create: (projectId: number, data: { film_id: number; package_film_id?: number; order_index?: number }): Promise<any> =>
                client.post(`/api/schedule/projects/${projectId}/films`, data),
            delete: (projectFilmId: number): Promise<void> =>
                client.delete(`/api/schedule/projects/films/${projectFilmId}`),
            upsertSceneSchedule: (projectFilmId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/projects/films/${projectFilmId}/scenes`, data),
            bulkUpsertSceneSchedules: (projectFilmId: number, schedules: unknown[]): Promise<any[]> =>
                client.post(`/api/schedule/projects/films/${projectFilmId}/scenes/bulk`, schedules),
            initializeFromPackage: (projectId: number, packageId: number): Promise<any> =>
                client.post(`/api/schedule/projects/${projectId}/initialize-from-package/${packageId}`, {}),
            templates: (projectId: number): Promise<any[]> =>
                client.get(`/api/schedule/projects/${projectId}/film-templates`),
            placeBooked: (projectId: number): Promise<any[]> =>
                client.post(`/api/schedule/projects/${projectId}/films/place-booked`, {}),
            placeTemplate: (projectId: number, key: string, cameraCount?: number): Promise<any[]> =>
                client.post(`/api/schedule/projects/${projectId}/films/from-template`, { key, camera_count: cameraCount }),
        },

        inquiryEventDays: {
            getAll: (inquiryId: number): Promise<any[]> =>
                client.get(`/api/schedule/inquiries/${inquiryId}/event-days`),
            create: (inquiryId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/event-days`, data),
            update: (eventDayId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/inquiries/event-days/${eventDayId}`, data),
            delete: (eventDayId: number): Promise<void> =>
                client.delete(`/api/schedule/inquiries/event-days/${eventDayId}`),
        },

        inquirySections: {
            list: (inquiryId: number, eventDayId: number): Promise<Array<{ id: number; name: string; order_index: number; color?: string | null }>> =>
                client.get(`/api/schedule/inquiries/${inquiryId}/event-days/${eventDayId}/sections`),
            create: (inquiryId: number, eventDayId: number, data: { name: string; color?: string; order_index?: number }): Promise<{ id: number; name: string; order_index: number }> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/event-days/${eventDayId}/sections`, data),
            update: (sectionId: number, data: { name?: string; order_index?: number; color?: string | null }): Promise<{ id: number }> =>
                client.patch(`/api/schedule/inquiries/sections/${sectionId}`, data),
            remove: (sectionId: number): Promise<{ id: number; activitiesRetained: number }> =>
                client.delete(`/api/schedule/inquiries/sections/${sectionId}`),
        },

        inquiryActivities: {
            getAll: (inquiryId: number): Promise<any[]> =>
                client.get(`/api/schedule/inquiries/${inquiryId}/activities`),
            getByDay: (inquiryId: number, eventDayId: number): Promise<any[]> =>
                client.get(`/api/schedule/inquiries/${inquiryId}/activities/${eventDayId}`),
            create: (inquiryId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/activities`, data),
            update: (activityId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/inquiries/activities/${activityId}`, data),
            delete: (activityId: number): Promise<void> =>
                client.delete(`/api/schedule/inquiries/activities/${activityId}`),
        },

        inquiryFilms: {
            getAll: (inquiryId: number): Promise<any[]> =>
                client.get(`/api/schedule/inquiries/${inquiryId}/films`),
            create: (inquiryId: number, data: { film_id: number; package_film_id?: number; order_index?: number }): Promise<any> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/films`, data),
            delete: (filmId: number): Promise<void> =>
                client.delete(`/api/schedule/projects/films/${filmId}`),
            upsertSceneSchedule: (filmId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/projects/films/${filmId}/scenes`, data),
            bulkUpsertSceneSchedules: (filmId: number, schedules: unknown[]): Promise<any[]> =>
                client.post(`/api/schedule/projects/films/${filmId}/scenes/bulk`, schedules),
            templates: (inquiryId: number): Promise<any[]> =>
                client.get(`/api/schedule/inquiries/${inquiryId}/film-templates`),
            placeBooked: (inquiryId: number): Promise<any[]> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/films/place-booked`, {}),
            placeTemplate: (inquiryId: number, key: string, cameraCount?: number): Promise<any[]> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/films/from-template`, { key, camera_count: cameraCount }),
        },

        renameFilm: (projectFilmId: number, title: string): Promise<any> =>
            client.patch(`/api/schedule/films/${projectFilmId}/title`, { title }),

        instanceMoments: {
            getByActivity: (activityId: number): Promise<any[]> =>
                client.get(`/api/schedule/instance/activities/${activityId}/moments`),
            createForProject: (projectId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/projects/${projectId}/activity-moments`, data),
            createForInquiry: (inquiryId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/activity-moments`, data),
            update: (momentId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/instance/moments/${momentId}`, data),
            delete: (momentId: number): Promise<void> =>
                client.delete(`/api/schedule/instance/moments/${momentId}`),
            removalPreview: (momentId: number): Promise<any> =>
                client.get(`/api/schedule/instance/moments/${momentId}/removal-preview`),
            remove: (momentId: number): Promise<any> =>
                client.post(`/api/schedule/instance/moments/${momentId}/remove`, {}),
            restore: (momentId: number): Promise<any> =>
                client.post(`/api/schedule/instance/moments/${momentId}/restore`, {}),
            setCoverage: (momentId: number, mode: 'INHERIT' | 'CUSTOM', slots: string[] = []): Promise<any> =>
                client.post(`/api/schedule/instance/moments/${momentId}/coverage`, { mode, slots }),
            relinkFilmMoment: (filmMomentId: number, projectMomentId: number): Promise<any> =>
                client.post(`/api/schedule/instance/film-moments/${filmMomentId}/relink`, { projectMomentId }),
            reorder: (activityId: number, momentIds: number[]): Promise<any[]> =>
                client.post(`/api/schedule/instance/activities/${activityId}/moments/reorder`, { moment_ids: momentIds }),
        },

        instanceSubjects: {
            getForProject: (projectId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/projects/${projectId}/subjects${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            getForInquiry: (inquiryId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/inquiries/${inquiryId}/subjects${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            createForProject: (projectId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/projects/${projectId}/subjects`, data),
            createForInquiry: (inquiryId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/subjects`, data),
            update: (subjectId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/instance/subjects/${subjectId}`, data),
            delete: (subjectId: number): Promise<void> =>
                client.delete(`/api/schedule/instance/subjects/${subjectId}`),
            assignActivity: (subjectId: number, activityId: number): Promise<any> =>
                client.post(`/api/schedule/instance/subjects/${subjectId}/activities/${activityId}`, {}),
            unassignActivity: (subjectId: number, activityId: number): Promise<any> =>
                client.delete(`/api/schedule/instance/subjects/${subjectId}/activities/${activityId}`),
        },

        instanceLocationSlots: {
            getForProject: (projectId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/projects/${projectId}/location-slots${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            getForInquiry: (inquiryId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/inquiries/${inquiryId}/location-slots${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            createForProject: (projectId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/projects/${projectId}/location-slots`, data),
            createForInquiry: (inquiryId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/location-slots`, data),
            update: (slotId: number, data: { name?: string | null; address?: string | null; notes?: string | null }): Promise<any> =>
                client.patch(`/api/schedule/instance/location-slots/${slotId}`, data),
            delete: (slotId: number): Promise<void> =>
                client.delete(`/api/schedule/instance/location-slots/${slotId}`),
            assignActivity: (slotId: number, activityId: number): Promise<any> =>
                client.post(`/api/schedule/instance/location-slots/${slotId}/activities/${activityId}`, {}),
            unassignActivity: (slotId: number, activityId: number): Promise<any> =>
                client.delete(`/api/schedule/instance/location-slots/${slotId}/activities/${activityId}`),
        },

        instanceCrewSlots: {
            getForProject: (projectId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/projects/${projectId}/crew-slots${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            getForInquiry: (inquiryId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/inquiries/${inquiryId}/crew-slots${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            createForProject: (projectId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/projects/${projectId}/crew-slots`, data),
            createForInquiry: (inquiryId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/inquiries/${inquiryId}/crew-slots`, data),
            update: (slotId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/instance/crew-slots/${slotId}`, data),
            assignCrew: (slotId: number, crewId: number | null): Promise<any> =>
                client.patch(`/api/schedule/instance/crew-slots/${slotId}/assign`, { crew_id: crewId }),
            delete: (slotId: number): Promise<void> =>
                client.delete(`/api/schedule/instance/crew-slots/${slotId}`),
            setEquipment: (slotId: number, equipment: { equipment_id: number; is_primary: boolean }[]): Promise<any> =>
                client.post(`/api/schedule/instance/crew-slots/${slotId}/equipment`, { equipment }),
            assignActivity: (slotId: number, activityId: number): Promise<any> =>
                client.post(`/api/schedule/instance/crew-slots/${slotId}/activities/${activityId}`, {}),
            unassignActivity: (slotId: number, activityId: number): Promise<any> =>
                client.delete(`/api/schedule/instance/crew-slots/${slotId}/activities/${activityId}`),
        },

        projectInstanceEventDays: {
            getAll: (projectId: number): Promise<any[]> =>
                client.get(`/api/schedule/projects/${projectId}/instance-event-days`),
        },

        projectAllActivities: {
            getAll: (projectId: number): Promise<any[]> =>
                client.get(`/api/schedule/projects/${projectId}/all-activities`),
        },

        getResolved: (filmId: number, params?: { packageFilmId?: number; projectFilmId?: number }): Promise<any> => {
            const query = new URLSearchParams();
            if (params?.packageFilmId) query.set('packageFilmId', String(params.packageFilmId));
            if (params?.projectFilmId) query.set('projectFilmId', String(params.projectFilmId));
            const qs = query.toString();
            return client.get(`/api/schedule/resolved/${filmId}${qs ? `?${qs}` : ''}`);
        },

        projectPackageSnapshot: {
            getSummary: (projectId: number): Promise<any> =>
                client.get(`/api/projects/${projectId}/package-snapshot`),
            getEventDays: (projectId: number): Promise<any[]> =>
                client.get(`/api/projects/${projectId}/package-snapshot/event-days`),
            getActivities: (projectId: number): Promise<any[]> =>
                client.get(`/api/projects/${projectId}/package-snapshot/activities`),
            getCrewSlots: (projectId: number): Promise<any[]> =>
                client.get(`/api/projects/${projectId}/package-snapshot/crew-slots`),
            getSubjects: (projectId: number): Promise<any[]> =>
                client.get(`/api/projects/${projectId}/package-snapshot/subjects`),
            getLocations: (projectId: number): Promise<any[]> =>
                client.get(`/api/projects/${projectId}/package-snapshot/locations`),
            getFilms: (projectId: number): Promise<any[]> =>
                client.get(`/api/projects/${projectId}/package-snapshot/films`),
            getActivityMoments: (projectId: number, activityId: number): Promise<any[]> =>
                client.get(`/api/projects/${projectId}/package-snapshot/activities/${activityId}/moments`),
        },

        syncFromPackage: {
            project: (projectId: number): Promise<any> =>
                client.post(`/api/projects/${projectId}/schedule/sync-from-package`, {}),
            inquiry: (inquiryId: number): Promise<any> =>
                client.post(`/api/inquiries/${inquiryId}/schedule/sync-from-package`, {}),
        },

        scheduleDiff: {
            project: (projectId: number): Promise<any> =>
                client.get(`/api/projects/${projectId}/schedule/diff`),
            inquiry: (inquiryId: number): Promise<any> =>
                client.get(`/api/inquiries/${inquiryId}/schedule/diff`),
        },
    };
}

export type ScheduleInstanceApi = ReturnType<typeof createScheduleInstanceApi>;
