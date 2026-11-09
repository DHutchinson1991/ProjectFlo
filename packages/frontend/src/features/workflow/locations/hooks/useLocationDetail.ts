'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { locationsApi } from '../api';
import type { LocationsLibrary, LocationSpace } from '../types';

export const locationDetailKeys = {
    detail: (id: number) => ['locations', 'detail', id] as const,
};

export function useLocationDetail(locationId: number) {
    const queryClient = useQueryClient();

    const [locationForm, setLocationForm] = useState<Partial<LocationsLibrary>>({});
    const [snackbarOpen, setSnackbarOpen] = useState(false);

    const query = useQuery({
        queryKey: locationDetailKeys.detail(locationId),
        queryFn: () => locationsApi.getById(locationId),
        enabled: !!locationId,
    });

    // Sync the local form whenever the resolved data changes (new ID or refetch)
    useEffect(() => {
        if (query.data) {
            setLocationForm(query.data);
        }
    }, [query.data]);

    const updateMutation = useMutation({
        mutationFn: (payload: Partial<LocationsLibrary>) =>
            locationsApi.update(locationId, payload),
        onSuccess: (updated) => {
            queryClient.setQueryData(locationDetailKeys.detail(locationId), updated);
            setLocationForm(updated);
            setSnackbarOpen(true);
        },
    });

    const invalidateLocation = () =>
        queryClient.invalidateQueries({ queryKey: locationDetailKeys.detail(locationId) });

    const createSpaceMutation = useMutation({
        mutationFn: (payload: Parameters<typeof locationsApi.spaces.create>[1]) =>
            locationsApi.spaces.create(locationId, payload),
        onSuccess: invalidateLocation,
    });

    const updateSpaceMutation = useMutation({
        mutationFn: ({ spaceId, payload }: { spaceId: number; payload: Partial<LocationSpace> }) =>
            locationsApi.spaces.update(spaceId, payload),
        onSuccess: invalidateLocation,
    });

    const deleteSpaceMutation = useMutation({
        mutationFn: (spaceId: number) => locationsApi.spaces.delete(spaceId),
        onSuccess: invalidateLocation,
    });

    const handleSaveLocation = (overrideForm?: Partial<LocationsLibrary>) => {
        updateMutation.mutate(overrideForm ?? locationForm);
    };

    return {
        location: query.data ?? null,
        locationForm,
        setLocationForm,
        loading: query.isPending,
        saving: updateMutation.isPending,
        error:
            query.error instanceof Error
                ? query.error.message
                : updateMutation.error instanceof Error
                  ? updateMutation.error.message
                  : '',
        snackbarOpen,
        setSnackbarOpen,
        handleSaveLocation,
        createSpace: (payload: Parameters<typeof locationsApi.spaces.create>[1]) =>
            createSpaceMutation.mutateAsync(payload),
        updateSpace: (spaceId: number, payload: Partial<LocationSpace>) =>
            updateSpaceMutation.mutateAsync({ spaceId, payload }),
        deleteSpace: (spaceId: number) => deleteSpaceMutation.mutateAsync(spaceId),
        spaceSaving: createSpaceMutation.isPending || updateSpaceMutation.isPending || deleteSpaceMutation.isPending,
    };
}
