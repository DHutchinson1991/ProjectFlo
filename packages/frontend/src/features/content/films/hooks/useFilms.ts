import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateFilmDto, Film, UpdateFilmDto } from "../types";
import { filmsApi } from "../api";

export const filmListKey = (brandId?: number) => ["films", "list", brandId ?? 0] as const;

const FILM_LIST_STALE_MS = 5 * 60 * 1000;

export const useFilms = (brandId?: number, options?: { load?: boolean }) => {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: filmListKey(brandId),
    queryFn: () => filmsApi.films.getAll(brandId),
    enabled: (options?.load ?? true) && brandId != null,
    staleTime: FILM_LIST_STALE_MS,
  });

  const createFilm = useCallback(async (payload: CreateFilmDto) => {
    const created = await filmsApi.films.create(payload);
    queryClient.setQueryData<Film[]>(filmListKey(brandId), (prev) => [created, ...(prev ?? [])]);
    return created;
  }, [brandId, queryClient]);

  const updateFilm = useCallback(async (id: number, payload: UpdateFilmDto) => {
    const updated = await filmsApi.films.update(id, payload);
    queryClient.setQueryData<Film[]>(filmListKey(brandId), (prev) =>
      (prev ?? []).map((film) => (film.id === id ? updated : film)),
    );
    return updated;
  }, [brandId, queryClient]);

  const deleteFilm = useCallback(async (id: number) => {
    await filmsApi.films.delete(id);
    queryClient.setQueryData<Film[]>(filmListKey(brandId), (prev) =>
      (prev ?? []).filter((film) => film.id !== id),
    );
  }, [brandId, queryClient]);

  return {
    films: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : query.error ? "Failed to load films" : null,
    reload: () => queryClient.invalidateQueries({ queryKey: filmListKey(brandId) }),
    createFilm,
    updateFilm,
    deleteFilm,
  };
};
