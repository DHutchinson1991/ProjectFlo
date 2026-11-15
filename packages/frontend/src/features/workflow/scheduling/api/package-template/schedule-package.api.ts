import type { ApiClient } from '@/shared/api/client';

// ─── Package Schedule API ─────────────────────────────────────────────────────

export function createSchedulePackageApi(client: ApiClient) {
    return {
        packageEventDays: {
            getAll: (packageId: number): Promise<any[]> =>
                client.get(`/api/schedule/packages/${packageId}/event-days`),
            add: (packageId: number, eventDayId: number): Promise<any> =>
                client.post(`/api/schedule/packages/${packageId}/event-days`, { event_day_template_id: eventDayId }),
            remove: (packageId: number, eventDayId: number): Promise<void> =>
                client.delete(`/api/schedule/packages/${packageId}/event-days/${eventDayId}`),
            set: (packageId: number, eventDayIds: number[]): Promise<any[]> =>
                client.post(`/api/schedule/packages/${packageId}/event-days/set`, { event_day_template_ids: eventDayIds }),
        },

        packageSections: {
            list: (packageId: number, packageEventDayId: number): Promise<Array<{ id: number; name: string; order_index: number; color?: string | null }>> =>
                client.get(`/api/schedule/packages/${packageId}/event-days/${packageEventDayId}/sections`),
            create: (packageId: number, packageEventDayId: number, data: { name: string; color?: string; order_index?: number }): Promise<{ id: number; name: string; order_index: number; color?: string | null }> =>
                client.post(`/api/schedule/packages/${packageId}/event-days/${packageEventDayId}/sections`, data),
            update: (sectionId: number, data: { name?: string; color?: string | null; order_index?: number }): Promise<{ id: number; name: string; order_index: number }> =>
                client.patch(`/api/schedule/packages/sections/${sectionId}`, data),
            remove: (sectionId: number): Promise<{ id: number; activitiesRetained: number }> =>
                client.delete(`/api/schedule/packages/sections/${sectionId}`),
        },

        packageActivities: {
            getAll: (packageId: number): Promise<any[]> =>
                client.get(`/api/schedule/packages/${packageId}/activities`),
            getByDay: (packageId: number, packageEventDayId: number): Promise<any[]> =>
                client.get(`/api/schedule/packages/${packageId}/activities/day/${packageEventDayId}`),
            create: (packageId: number, data: {
                package_event_day_id: number;
                name: string;
                description?: string;
                color?: string;
                icon?: string;
                start_time?: string;
                end_time?: string;
                duration_minutes?: number;
                order_index?: number;
            }): Promise<any> =>
                client.post(`/api/schedule/packages/${packageId}/activities`, data),
            update: (activityId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/packages/activities/${activityId}`, data),
            delete: (activityId: number): Promise<void> =>
                client.delete(`/api/schedule/packages/activities/${activityId}`),
            reorder: (packageId: number, packageEventDayId: number, activityIds: number[]): Promise<any[]> =>
                client.post(`/api/schedule/packages/${packageId}/activities/day/${packageEventDayId}/reorder`, { activity_ids: activityIds }),
            setCoverage: (activityId: number, slots: string[]): Promise<any> =>
                client.post(`/api/schedule/packages/activities/${activityId}/coverage`, { slots }),
        },

        packageActivityMoments: {
            getAll: (activityId: number): Promise<any[]> =>
                client.get(`/api/schedule/packages/activities/${activityId}/moments`),
            create: (activityId: number, data: {
                name: string;
                order_index?: number;
                duration_seconds?: number;
                is_required?: boolean;
                notes?: string;
            }): Promise<any> =>
                client.post(`/api/schedule/packages/activities/${activityId}/moments`, data),
            bulkCreate: (activityId: number, moments: Array<{
                name: string;
                order_index?: number;
                duration_seconds?: number;
                is_required?: boolean;
                notes?: string;
            }>): Promise<any[]> =>
                client.post(`/api/schedule/packages/activities/${activityId}/moments/bulk`, { moments }),
            update: (momentId: number, data: {
                name?: string;
                order_index?: number;
                duration_seconds?: number;
                is_required?: boolean;
                notes?: string;
            }): Promise<any> =>
                client.patch(`/api/schedule/packages/activities/moments/${momentId}`, data),
            delete: (momentId: number): Promise<void> =>
                client.delete(`/api/schedule/packages/activities/moments/${momentId}`),
            removalPreview: (momentId: number): Promise<any> =>
                client.get(`/api/schedule/packages/activities/moments/${momentId}/removal-preview`),
            remove: (momentId: number): Promise<any> =>
                client.post(`/api/schedule/packages/activities/moments/${momentId}/remove`, {}),
            restore: (momentId: number): Promise<any> =>
                client.post(`/api/schedule/packages/activities/moments/${momentId}/restore`, {}),
            setCoverage: (momentId: number, mode: 'INHERIT' | 'CUSTOM', slots: string[] = []): Promise<any> =>
                client.post(`/api/schedule/packages/activities/moments/${momentId}/coverage`, { mode, slots }),
            relinkFilmMoment: (filmMomentId: number, packageMomentId: number): Promise<any> =>
                client.post(`/api/schedule/packages/films/moments/${filmMomentId}/relink`, { packageMomentId }),
            relinkFilmBeat: (beatId: number, packageMomentId: number): Promise<any> =>
                client.post(`/api/schedule/packages/films/beats/${beatId}/relink`, { packageMomentId }),
            reorder: (activityId: number, momentIds: number[]): Promise<any[]> =>
                client.post(`/api/schedule/packages/activities/${activityId}/moments/reorder`, { moment_ids: momentIds }),
        },

        packageEventDaySubjects: {
            getAll: (packageId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/packages/${packageId}/subjects${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            create: (packageId: number, data: {
                event_day_template_id: number;
                name: string;
                count?: number;
                package_activity_id?: number;
                role_template_id?: number;
                category?: string;
                notes?: string;
                order_index?: number;
            }): Promise<any> =>
                client.post(`/api/schedule/packages/${packageId}/subjects`, data),
            update: (subjectId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/packages/subjects/${subjectId}`, data),
            delete: (subjectId: number): Promise<void> =>
                client.delete(`/api/schedule/packages/subjects/${subjectId}`),
            assignActivity: (subjectId: number, activityId: number): Promise<any> =>
                client.post(`/api/schedule/packages/subjects/${subjectId}/activities/${activityId}`, {}),
            unassignActivity: (subjectId: number, activityId: number): Promise<any> =>
                client.delete(`/api/schedule/packages/subjects/${subjectId}/activities/${activityId}`),
        },

        packageEventDayLocations: {
            getAll: (packageId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/packages/${packageId}/locations${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            create: (packageId: number, data: {
                event_day_template_id: number;
                location_id: number;
                package_activity_id?: number;
                notes?: string;
                order_index?: number;
            }): Promise<any> =>
                client.post(`/api/schedule/packages/${packageId}/locations`, data),
            update: (locationId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/packages/locations/${locationId}`, data),
            delete: (locationId: number): Promise<void> =>
                client.delete(`/api/schedule/packages/locations/${locationId}`),
        },

        packageLocationSlots: {
            getAll: (packageId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/packages/${packageId}/location-slots${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            create: (packageId: number, data: {
                event_day_template_id: number;
                location_number?: number;
            }): Promise<any> =>
                client.post(`/api/schedule/packages/${packageId}/location-slots`, data),
            update: (slotId: number, data: { location_number?: number }): Promise<any> =>
                client.patch(`/api/schedule/packages/location-slots/${slotId}`, data),
            delete: (slotId: number): Promise<void> =>
                client.delete(`/api/schedule/packages/location-slots/${slotId}`),
            assignActivity: (slotId: number, activityId: number): Promise<any> =>
                client.post(`/api/schedule/packages/location-slots/${slotId}/activities/${activityId}`, {}),
            unassignActivity: (slotId: number, activityId: number): Promise<any> =>
                client.delete(`/api/schedule/packages/location-slots/${slotId}/activities/${activityId}`),
        },

        packageSpaceSlots: {
            getAll: (packageId: number, eventDayId?: number): Promise<any[]> =>
                client.get(`/api/schedule/packages/${packageId}/space-slots${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
            create: (packageId: number, data: {
                event_day_template_id: number;
                label: string;
                location_slot_id?: number;
                location_space_id?: number;
                space_type_tags?: string[];
            }): Promise<any> =>
                client.post(`/api/schedule/packages/${packageId}/space-slots`, data),
            update: (slotId: number, data: {
                label?: string;
                location_slot_id?: number | null;
                location_space_id?: number | null;
                space_type_tags?: string[];
            }): Promise<any> =>
                client.patch(`/api/schedule/packages/space-slots/${slotId}`, data),
            delete: (slotId: number): Promise<void> =>
                client.delete(`/api/schedule/packages/space-slots/${slotId}`),
            assignActivity: (slotId: number, activityId: number): Promise<any> =>
                client.post(`/api/schedule/packages/space-slots/${slotId}/activities/${activityId}`, {}),
            unassignActivity: (slotId: number, activityId: number): Promise<any> =>
                client.delete(`/api/schedule/packages/space-slots/${slotId}/activities/${activityId}`),
            importFromVenue: (packageId: number, slotId: number, locationId: number): Promise<{ slots: any[]; results: { created: number; merged: number; skipped: number } }> =>
                client.post(`/api/schedule/packages/${packageId}/location-slots/${slotId}/import-spaces/${locationId}`, {}),
        },

        packageFilms: {
            getAll: (packageId: number): Promise<any[]> =>
                client.get(`/api/schedule/packages/${packageId}/films`),
            create: (packageId: number, data: { film_id: number; order_index?: number; notes?: string }): Promise<any> =>
                client.post(`/api/schedule/packages/${packageId}/films`, data),
            createContent: (packageId: number, data: {
                film_type: string;
                film_name?: string;
                montage_preset_id?: number;
                selected_activity_ids: number[];
                structure_template_id?: number;
                scene_configs: Array<{
                    activity_id: number;
                    mode: 'REALTIME' | 'MONTAGE';
                    montage_duration_seconds?: number;
                    montage_style?: string;
                    montage_bpm?: number;
                }>;
                scene_assignments: Array<{
                    scene_index: number;
                    activity_ids: number[];
                    moment_ids_by_activity: Array<{ activity_id: number; moment_ids: number[] }>;
                }>;
                audio_configs: Array<{
                    scene_index: number;
                    source_type?: string | null;
                    source_activity_id?: number;
                    source_moment_id?: number;
                    track_type: string;
                    notes?: string;
                }>;
                duration_overrides: Array<{ scene_index: number; duration_seconds: number }>;
                combine_montage: boolean;
                combined_montage_style?: string;
                combined_montage_duration?: number;
                scene_order: Array<{
                    id: string;
                    label: string;
                    mode: 'REALTIME' | 'MONTAGE';
                    activity_ids: number[];
                    style?: string;
                    is_combined: boolean;
                }>;
            }): Promise<{
                filmId: number;
                filmName: string;
                packageFilmId: number;
                scenesCreated: number;
                momentsPopulated: number;
                activityIds: number[];
                backgroundScenePrepStarted: number;
                backgroundScenePrepMode: 'async';
                runId: string;
            }> =>
                client.post(`/api/schedule/packages/${packageId}/films/create-content`, data),
            update: (packageFilmId: number, data: unknown): Promise<any> =>
                client.patch(`/api/schedule/packages/films/${packageFilmId}`, data),
            delete: (packageFilmId: number): Promise<void> =>
                client.delete(`/api/schedule/packages/films/${packageFilmId}`),
            getSchedule: (packageFilmId: number): Promise<any> =>
                client.get(`/api/schedule/packages/films/${packageFilmId}/schedule`),
            upsertSceneSchedule: (packageFilmId: number, data: unknown): Promise<any> =>
                client.post(`/api/schedule/packages/films/${packageFilmId}/scenes`, data),
            bulkUpsertSceneSchedules: (packageFilmId: number, schedules: unknown[]): Promise<any[]> =>
                client.post(`/api/schedule/packages/films/${packageFilmId}/scenes/bulk`, schedules),
            generateScenesFromSchedule: (packageId: number, packageFilmId: number): Promise<{
                filmId: number;
                forkedFilmId: number | null;
                created: number;
                alreadyCovered: number;
                activityCount: number;
                momentsCopied: number;
                scenes: Array<{ id: number; name: string; packageActivityId: number }>;
            }> =>
                client.post(`/api/schedule/packages/${packageId}/films/${packageFilmId}/generate-scenes`, {}),
        },

        packageSummary: {
            get: (packageId: number): Promise<any> =>
                client.get(`/api/schedule/packages/${packageId}/summary`),
        },
    };
}

export type SchedulePackageApi = ReturnType<typeof createSchedulePackageApi>;
