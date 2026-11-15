import type { ApiClient } from '@/shared/api/client';
import { buildAuthHeaders, getApiBaseUrl } from '@/shared/api/client/request';
import type {
    LocationsLibrary,
    LocationSpace,
    CreateLocationRequest,
    UpdateLocationRequest,
    FilmLocationAssignment,
    FilmSceneLocationAssignment,
    PackageLocationSlot,
    PackageEventDay,
    LocationCapacityFilter,
} from '../types';

export interface LocationsQueryParams {
    search?: string;
    city?: string;
    capacity?: Exclude<LocationCapacityFilter, 'all'>;
}

export type LocationsApi = ReturnType<typeof createLocationsApi>;

export const createLocationsApi = (client: ApiClient) => ({
    // ==================== LOCATIONS ====================

    getAll: (params?: LocationsQueryParams): Promise<LocationsLibrary[]> => {
        const query = new URLSearchParams();
        if (params?.search) query.set('search', params.search);
        if (params?.city) query.set('city', params.city);
        if (params?.capacity) query.set('capacity', params.capacity);
        const qs = query.toString();
        return client.get(qs ? `/api/locations?${qs}` : '/api/locations');
    },

    getById: (id: number): Promise<LocationsLibrary> =>
        client.get(`/api/locations/${id}`),

    create: (data: CreateLocationRequest): Promise<LocationsLibrary> =>
        client.post('/api/locations', data),

    update: (id: number, data: UpdateLocationRequest): Promise<LocationsLibrary> =>
        client.patch(`/api/locations/${id}`, data),

    delete: (id: number): Promise<void> =>
        client.delete(`/api/locations/${id}`),

    uploadPhoto: async (id: number, file: File, author: string): Promise<LocationsLibrary> => {
        const body = new FormData();
        body.set('photo', file);
        body.set('author', author);
        body.set('permission', 'yes');
        const headers = buildAuthHeaders(false);
        const response = await fetch(`${getApiBaseUrl()}/api/locations/${id}/photo`, { method: 'POST', headers, body });
        if (!response.ok) throw new Error('The photograph was not saved.');
        return response.json() as Promise<LocationsLibrary>;
    },

    // ==================== SPACES ====================

    spaces: {
        getAll: (locationId: number): Promise<LocationSpace[]> =>
            client.get(`/api/locations/${locationId}/spaces`),
        create: (locationId: number, data: Partial<Omit<LocationSpace, 'id' | 'location_id' | 'is_active' | 'created_at' | 'updated_at' | 'type_tags'>> & { name: string }): Promise<LocationSpace> =>
            client.post(`/api/locations/${locationId}/spaces`, data),
        update: (spaceId: number, data: Partial<Omit<LocationSpace, 'id' | 'location_id' | 'is_active' | 'created_at' | 'updated_at' | 'type_tags'>>): Promise<LocationSpace> =>
            client.patch(`/api/locations/spaces/${spaceId}`, data),
        delete: (spaceId: number): Promise<void> =>
            client.delete(`/api/locations/spaces/${spaceId}`),
    },

    // ==================== FILM LOCATIONS ====================

    filmLocations: {
        getByFilm: (filmId: number): Promise<FilmLocationAssignment[]> =>
            client.get(`/api/film-locations/films/${filmId}/locations`),

        addToFilm: (filmId: number, data: { location_id: number; notes?: string }): Promise<FilmLocationAssignment> =>
            client.post(`/api/film-locations/films/${filmId}/locations`, data),

        removeFromFilm: (filmId: number, locationId: number): Promise<void> =>
            client.delete(`/api/film-locations/films/${filmId}/locations/${locationId}`),

        getSceneLocation: (sceneId: number): Promise<FilmSceneLocationAssignment | null> =>
            client.get(`/api/film-locations/scenes/${sceneId}/location`),

        setSceneLocation: (sceneId: number, data: { location_id: number }): Promise<FilmSceneLocationAssignment> =>
            client.put(`/api/film-locations/scenes/${sceneId}/location`, data),

        clearSceneLocation: (sceneId: number): Promise<void> =>
            client.delete(`/api/film-locations/scenes/${sceneId}/location`),
    },

    // ==================== PACKAGE LOCATION SLOTS ====================

    packageLocationSlots: {
        getAll: (packageId: number, eventDayId?: number): Promise<PackageLocationSlot[]> =>
            client.get(`/api/schedule/packages/${packageId}/location-slots${eventDayId ? `?eventDayId=${eventDayId}` : ''}`),
    },

    packageEventDays: {
        getAll: (packageId: number): Promise<PackageEventDay[]> =>
            client.get(`/api/schedule/packages/${packageId}/event-days`),
    },
});
