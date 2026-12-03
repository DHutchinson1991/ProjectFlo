import { apiClient } from '@/shared/api/client';
import type { ApiClient } from '@/shared/api/client';
import type {
    CreateInquiryData,
    Inquiry,
    InquiryTaskEvent,
    InquiryTaskStatus,
    InquiryTask,
    InquiryTaskSubtask,
    InquiryAvailabilityResponse,
    InquiryCrewAvailabilityRow,
    InquiryEquipmentAvailabilityRow,
    UpdateInquiryData,
} from '@/features/workflow/inquiries/types';
import type {
    InquiryAvailabilityRequestStatus,
    InquiryEquipmentReservationStatus,
    InquiryScheduleDiffResult,
    InquiryScheduleSnapshotSummary,
    InquiryScheduleSyncResult,
} from '../types';
import type { InquiryApiResponse } from '../types/inquiry-api';
import { mapInquiryResponse } from '../mappers/inquiry-mappers';

export interface InquiryColumnPlace {
    role: 'ceremony' | 'reception';
    kind: string;
    label: string;
    identity: string | null;
    customerText: string | null;
    locationId: number | null;
    name: string | null;
    address: string | null;
    website: string | null;
    description: string | null;
    attribution: string | null;
    photoUrl: string | null;
    photoAuthor: string | null;
    photoLicense: string | null;
    photoSourceUrl: string | null;
    photoProvenance: string | null;
    showPin: boolean;
    lat: number | null;
    lng: number | null;
    pinSource: string | null;
    bounds: { south: number; north: number; west: number; east: number } | null;
    identityNote: string | null;
    filmingNotes: string | null;
    suggestions: Array<{ field: string; proposed: string }>;
    candidates: Array<{ name: string; address: string | null; locationId?: number; osmId?: string }>;
}

export interface InquiryColumnBrief {
    snapshot: string | null;
    snapshotMode: 'automatic' | 'manual';
    snapshotStale: boolean;
    priorities: Array<{ label: string; text: string }>;
    ceremony: InquiryColumnPlace;
    reception: InquiryColumnPlace;
    receptionSamePlace: boolean;
    receptionState: 'same' | 'different' | 'unsure' | 'unset';
    agreedLocations: Array<{ name: string | null; address: string | null }>;
}

export interface InquiryFilmSummary {
    id: number;
    film?: { name?: string | null } | null;
    name?: string | null;
}

function createInquiryScheduleSnapshotApi(client: ApiClient) {
    return {
        getSummary: (inquiryId: number) =>
            client.get<InquiryScheduleSnapshotSummary>(`/api/inquiries/${inquiryId}/schedule-snapshot`),
        getEventDays: (inquiryId: number) =>
            client.get<unknown[]>(`/api/inquiries/${inquiryId}/schedule-snapshot/event-days`),
        getActivities: (inquiryId: number) =>
            client.get<unknown[]>(`/api/inquiries/${inquiryId}/schedule-snapshot/activities`),
        getCrewSlots: (inquiryId: number) =>
            client.get<unknown[]>(`/api/inquiries/${inquiryId}/schedule-snapshot/crew-slots`),
        getSubjects: (inquiryId: number) =>
            client.get<unknown[]>(`/api/inquiries/${inquiryId}/schedule-snapshot/subjects`),
        getLocations: (inquiryId: number) =>
            client.get<unknown[]>(`/api/inquiries/${inquiryId}/schedule-snapshot/locations`),
        getFilms: (inquiryId: number) =>
            client.get<unknown[]>(`/api/inquiries/${inquiryId}/schedule-snapshot/films`),
        getActivityMoments: (inquiryId: number, activityId: number) =>
            client.get<unknown[]>(`/api/inquiries/${inquiryId}/schedule-snapshot/activities/${activityId}/moments`),
    };
}

export function createInquiriesApi(client: ApiClient) {
    return {
        getAll: async (): Promise<Inquiry[]> => {
            const raw = await client.get<InquiryApiResponse[]>('/api/inquiries');
            return raw.map(mapInquiryResponse);
        },
        getById: async (inquiryId: number): Promise<Inquiry> => {
            const raw = await client.get<InquiryApiResponse>(`/api/inquiries/${inquiryId}`);
            return mapInquiryResponse(raw);
        },
        create: (data: CreateInquiryData) => client.post<Inquiry>('/api/inquiries', data),
        update: (inquiryId: number, data: UpdateInquiryData) =>
            client.put<Inquiry>(`/api/inquiries/${inquiryId}`, data),
        convert: (inquiryId: number) =>
            client.post<{ projectId: number }>(`/api/inquiries/${inquiryId}/convert`),
        delete: (inquiryId: number) => client.delete<void>(`/api/inquiries/${inquiryId}`),

        getColumn: (inquiryId: number) => client.get<InquiryColumnBrief>(`/api/inquiries/${inquiryId}/column`),
        refreshLocations: (inquiryId: number) => client.post<InquiryColumnBrief>(`/api/inquiries/${inquiryId}/location-research`, {}),
        chooseLocation: (inquiryId: number, body: { role: 'ceremony' | 'reception'; locationId?: number; osmId?: string }) =>
            client.post<InquiryColumnBrief>(`/api/inquiries/${inquiryId}/location-choice`, body),
        confirmLocation: (inquiryId: number, role: 'ceremony' | 'reception') =>
            client.post<InquiryColumnBrief>(`/api/inquiries/${inquiryId}/location-confirm`, { role }),
        saveSnapshot: (inquiryId: number, text: string) =>
            client.put<InquiryColumnBrief>(`/api/inquiries/${inquiryId}/snapshot`, { text }),
        restoreSnapshot: (inquiryId: number) =>
            client.post<InquiryColumnBrief>(`/api/inquiries/${inquiryId}/snapshot/restore`, {}),
        getDiscoveryCall: (inquiryId: number) =>
            client.get<{
                id: number;
                title: string;
                start_time: string;
                end_time: string;
                meeting_type: 'ONLINE' | 'PHONE_CALL' | 'IN_PERSON' | 'VIDEO_CALL' | null;
                meeting_url: string | null;
                location: string | null;
            } | null>(`/api/inquiries/${inquiryId}/discovery-call`),
        skipDiscoveryCall: (inquiryId: number, reason: string) =>
            client.post<{
                inquiry_id: number;
                skipped: true;
                reason: string;
                skipped_at: string;
            }>(`/api/inquiries/${inquiryId}/discovery-call/skip`, { reason }),
        getCrewAvailability: (inquiryId: number) =>
            client.get<InquiryAvailabilityResponse<InquiryCrewAvailabilityRow>>(
                `/api/inquiries/${inquiryId}/crew-availability`
            ),
        getEquipmentAvailability: (inquiryId: number) =>
            client.get<InquiryAvailabilityResponse<InquiryEquipmentAvailabilityRow>>(
                `/api/inquiries/${inquiryId}/equipment-availability`
            ),
        sendAvailabilityRequest: (inquiryId: number, data: { crew_id: number; project_crew_slot_id?: number }) =>
            client.post<{ id: number; status: string }>(`/api/inquiries/${inquiryId}/availability-requests`, data),
        updateAvailabilityRequest: (
            inquiryId: number,
            requestId: number,
            status: InquiryAvailabilityRequestStatus,
        ) => client.patch<{ id: number; status: string }>(`/api/inquiries/${inquiryId}/availability-requests/${requestId}`, { status }),
        reserveEquipment: (inquiryId: number, assignmentId: number) =>
            client.post<{ id: number; status: string; equipment_availability_id: number }>(
                `/api/inquiries/${inquiryId}/equipment-reservations`,
                { assignment_id: assignmentId }
            ),
        cancelEquipmentReservation: (inquiryId: number, reservationId: number) =>
            client.delete<{ id: number; status: string }>(`/api/inquiries/${inquiryId}/equipment-reservations/${reservationId}`),
        updateEquipmentReservation: (
            inquiryId: number,
            reservationId: number,
            status: InquiryEquipmentReservationStatus,
        ) => client.patch<{ id: number; status: string }>(`/api/inquiries/${inquiryId}/equipment-reservations/${reservationId}`, { status }),
        toggleSlotConfirmed: (inquiryId: number, slotId: number, confirmed: boolean) =>
            client.patch<{ id: number; confirmed: boolean }>(`/api/inquiries/${inquiryId}/crew-slots/${slotId}/confirm`, { confirmed }),
        confirmAllSlotsForCrew: (inquiryId: number, crewId: number, confirmed: boolean) =>
            client.patch<{ crew_id: number; confirmed: boolean }>(`/api/inquiries/${inquiryId}/crew-slots/confirm-all`, { crew_id: crewId, confirmed }),
        swapEquipment: (inquiryId: number, assignmentId: number, newEquipmentId: number) =>
            client.patch<{ id: number; old_equipment_id: number; new_equipment_id: number }>(
                `/api/inquiries/${inquiryId}/equipment-assignments/${assignmentId}/swap`,
                { new_equipment_id: newEquipmentId }
            ),
        inquiryTasks: {
            getAll: (inquiryId: number) =>
                client.get<InquiryTask[]>(`/api/inquiries/${inquiryId}/tasks`),
            update: (
                inquiryId: number,
                taskId: number,
                data: {
                    status?: InquiryTaskStatus;
                    due_date?: string;
                    order_index?: number;
                    assigned_to_id?: number | null;
                },
            ) => client.patch<InquiryTask>(`/api/inquiries/${inquiryId}/tasks/${taskId}`, data),
            toggle: (inquiryId: number, taskId: number, completedById?: number) =>
                client.patch<InquiryTask>(
                    `/api/inquiries/${inquiryId}/tasks/${taskId}/toggle`,
                    completedById ? { completed_by_id: completedById } : {}
                ),
            generate: (inquiryId: number) =>
                client.post<InquiryTask[]>(`/api/inquiries/${inquiryId}/tasks/generate`),
            toggleSubtask: (inquiryId: number, subtaskId: number, completedById?: number) =>
                client.patch<InquiryTaskSubtask>(
                    `/api/inquiries/${inquiryId}/subtasks/${subtaskId}/toggle`,
                    completedById ? { completed_by_id: completedById } : {}
                ),
            getEvents: (inquiryId: number, taskId: number) =>
                client.get<InquiryTaskEvent[]>(`/api/inquiries/${inquiryId}/tasks/${taskId}/events`),
        },
        scheduleSnapshot: createInquiryScheduleSnapshotApi(client),
        projectFilms: (projectId: number) =>
            client.get<InquiryFilmSummary[]>(`/api/projects/${projectId}/package-snapshot/films`),
    };
}

export function createInquiryScheduleApi(client: ApiClient) {
    return {
        syncFromPackage: (inquiryId: number) =>
            client.post<InquiryScheduleSyncResult>(`/api/inquiries/${inquiryId}/schedule/sync-from-package`, {}),
        getDiff: (inquiryId: number) =>
            client.get<InquiryScheduleDiffResult>(`/api/inquiries/${inquiryId}/schedule/diff`),
    };
}

export const inquiriesApi = createInquiriesApi(apiClient);
export const inquiryScheduleApi = createInquiryScheduleApi(apiClient);

export type InquiriesApi = ReturnType<typeof createInquiriesApi>;
export type InquiryScheduleApi = ReturnType<typeof createInquiryScheduleApi>;
