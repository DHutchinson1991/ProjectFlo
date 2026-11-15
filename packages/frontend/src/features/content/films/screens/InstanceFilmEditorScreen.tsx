"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Alert, Box, Link, Stack, Typography } from "@mui/material";
import { useRouter, useSearchParams } from "next/navigation";
import { ContentBuilder } from "@/features/content/content-builder";
import { FilmApiProvider, createProjectFilmApi, createInquiryFilmApi, type FilmContentApi } from "../components/FilmApiContext";
import { FilmRightPanel, FilmEditorShell } from "../components";
import { useFilmEquipment } from "../hooks";
import { useTimelineStorage, useTimelineSave } from "@/features/content/content-builder/hooks/data";
import { useSubjects } from "@/features/content/subjects";
import { FilmType } from "@/features/content/films/types";
import type { Film } from "@/features/content/films/types";
import { useBrand } from "@/features/platform/brand";
import type { FilmEquipmentAssignmentsBySlot } from "../types/film-equipment.types";
import { filmsApi } from "@/features/content/films/api";
import { scheduleApi } from "@/features/workflow/scheduling/api";
import { WeddingShotList } from "@/features/workflow/scheduling/components/instance/WeddingShotList";
import { weddingFilmDisplayTitle } from "@/features/workflow/scheduling/components/instance/wedding-film-display";
import { instanceFilmsApi } from "@/features/content/films/api/instance-films.api";
import { buildAssignmentsBySlot } from "@/features/content/films/utils/equipmentAssignments";
import { transformBackendTrack } from "@/features/content/films/utils/trackUtils";
import { getSceneColorByType } from "@/features/content/content-builder";
import { enrichScenesWithBeats } from "@/features/content/scenes/utils";
import type { TimelineScene } from "@/features/content/content-builder/types/timeline";

/**
 * Instance Film Editor Screen
 *
 * Mounts the existing ContentBuilder for project/inquiry film instances,
 * exactly matching the library film editor's feature set (right panel with
 * Activities / Equipment / Subjects / Crew Slots tabs, equipment assignments,
 * subject counts, film name editing, etc.).
 *
 * Data flow:
 *   • Library Film object loaded via `filmId` query param for metadata / right-panel tabs.
 *   • Instance scenes & tracks loaded from /instance-films endpoints.
 *   • FilmApiProvider wraps ContentBuilder so all save/delete operations
 *     route through the adapter instead of the library /scenes endpoints.
 */
interface InstanceFilmEditorScreenProps {
    projectFilmId: number;
}

export function InstanceFilmEditorScreen({ projectFilmId }: InstanceFilmEditorScreenProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const hasInitialized = useRef(false);
    const { currentBrand } = useBrand();
    const lastBrandId = useRef<number | null>(null);

    const mode = (searchParams.get("mode") as "project" | "inquiry") || "project";
    const libraryFilmId = searchParams.get("filmId") ? parseInt(searchParams.get("filmId")!, 10) : null;
    const projectId = searchParams.get("projectId");
    const inquiryId = searchParams.get("inquiryId");
    const linkedPackageId = searchParams.get("packageId");
    const linkedActivityId = searchParams.get("activityId");
    const linkedPackageHref = linkedPackageId ? `/packages/${linkedPackageId}` : null;

    // Library film id for right-panel tabs / subjects / equipment.
    // Never fall back to projectFilmId — that id belongs to ProjectFilm, not Film.
    const [resolvedLibraryFilmId, setResolvedLibraryFilmId] = useState<number | null>(libraryFilmId);
    useEffect(() => {
        if (libraryFilmId) setResolvedLibraryFilmId(libraryFilmId);
    }, [libraryFilmId]);
    const filmIdForLibrary = resolvedLibraryFilmId ?? 0;

    // ── Core data state ─────────────────────────────────────────────
    const [film, setFilm] = useState<Film | null>(null);
    const [filmScenes, setFilmScenes] = useState<TimelineScene[]>([]);
    const [tracks, setTracks] = useState<any[]>([]);
    const [layers, setLayers] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Equipment state for ContentBuilder
    const [equipmentSummary, setEquipmentSummary] = useState<{
        cameras: number; audio: number; music: number;
    } | null>(null);
    const [equipmentAssignmentsBySlot, setEquipmentAssignmentsBySlot] = useState<FilmEquipmentAssignmentsBySlot>({});

    // ── Build the FilmContentApi adapter ─────────────────────────────
    const filmApi: FilmContentApi = React.useMemo(() => {
        return mode === "inquiry"
            ? createInquiryFilmApi(projectFilmId)
            : createProjectFilmApi(projectFilmId);
    }, [mode, projectFilmId]);

    // ── Timeline storage (localStorage/sessionStorage keyed to instance) ──
    const { saveTimeline, saveTracks: saveTracksToStorage } = useTimelineStorage(projectFilmId);

    // ── Subjects (loads from library film — shared subject library) ───
    const {
        subjects,
        templates: subjectTemplates,
        createSubject,
        deleteSubject,
        loadTemplates,
    } = useSubjects(filmIdForLibrary);

    // ── Equipment management (operates on library film via right panel) ─
    const { handleEquipmentChange } = useFilmEquipment(
        filmIdForLibrary,
        setTracks,
        saveTracksToStorage,
    );

    // ── Timeline save hook (routes through filmApi adapter) ──────────
    const { handleSave } = useTimelineSave(
        projectFilmId,
        saveTimeline,
        saveTracksToStorage,
        filmApi,
    );

    // ── Film name save ──────────────────────────────────────────────
    const handleSaveFilm = useCallback(async (newName: string) => {
        if (!film) return;
        try {
            await scheduleApi.renameFilm(projectFilmId, newName);
            setFilm({ ...film, name: newName.trim() || film.name });
        } catch (err) {
            console.error("Failed to update film name:", err);
            throw err;
        }
    }, [film, setFilm, projectFilmId]);

    // ── Subject handlers ────────────────────────────────────────────
    const handleAddSubject = useCallback(async (name: string, roleTemplateId?: number) => {
        try {
            await createSubject({
                name,
                role_template_id: roleTemplateId ?? 0,
            });
        } catch (err) {
            console.error("Failed to create subject:", err);
            throw err;
        }
    }, [filmIdForLibrary, createSubject]);

    const handleDeleteSubject = useCallback(async (subjectId: number) => {
        try {
            await deleteSubject(subjectId);
        } catch (err) {
            console.error("Failed to delete subject:", err);
            throw err;
        }
    }, [deleteSubject]);

    // ── Load all data on mount ──────────────────────────────────────
    useEffect(() => {
        if (!currentBrand) return;

        if (lastBrandId.current !== currentBrand.id) {
            hasInitialized.current = false;
            lastBrandId.current = currentBrand.id;
        }

        if (hasInitialized.current) return;
        hasInitialized.current = true;

        const init = async () => {
            setLoading(true);
            setError(null);
            try {
                // 1. Resolve library Film id (query param or ProjectFilm.film_id), then load metadata.
                let filmData: Film | null = null;
                let linkedLibraryFilmId = libraryFilmId;
                if (inquiryId || projectId) {
                    try {
                        const rows = inquiryId
                            ? await scheduleApi.inquiryFilms.getAll(Number(inquiryId))
                            : await scheduleApi.projectFilms.getAll(Number(projectId));
                        const row = (rows as Array<{
                            id: number;
                            film_id?: number;
                            title?: string | null;
                            camera_count?: number | null;
                            film?: { id?: number; name?: string };
                        }>).find((item) => item.id === projectFilmId);
                        if (row) {
                            linkedLibraryFilmId =
                                linkedLibraryFilmId ??
                                row.film_id ??
                                row.film?.id ??
                                null;
                            if (linkedLibraryFilmId) {
                                setResolvedLibraryFilmId(linkedLibraryFilmId);
                            }
                            if (linkedLibraryFilmId) {
                                try {
                                    filmData = await filmsApi.films.getById(linkedLibraryFilmId) as Film;
                                } catch {
                                    console.warn("Could not load library film — using synthetic object");
                                }
                            }
                            if (filmData) {
                                filmData = {
                                    ...filmData,
                                    name: weddingFilmDisplayTitle({
                                        name: row.film?.name || filmData.name,
                                        title: row.title,
                                        camera_count: row.camera_count,
                                    }),
                                };
                            }
                        }
                    } catch {
                        console.warn("Could not load this wedding's film title");
                    }
                }
                if (!filmData && linkedLibraryFilmId) {
                    try {
                        filmData = await filmsApi.films.getById(linkedLibraryFilmId) as Film;
                        setResolvedLibraryFilmId(linkedLibraryFilmId);
                    } catch {
                        console.warn("Could not load library film — using synthetic object");
                    }
                }

                // 2. Load instance scenes & tracks in parallel with layers & templates
                let [instanceScenes, instanceTracks, layersData] = await Promise.all([
                    instanceFilmsApi.scenes.getAll(projectFilmId),
                    instanceFilmsApi.tracks.getAll(projectFilmId),
                    filmsApi.timelineLayers.getAll().catch(() => []),
                ]);

                // 2b. Auto-clone: if instance tables are empty but a library film
                //     is linked, trigger a deep-clone and reload the data.
                if (
                    (!instanceScenes || instanceScenes.length === 0) &&
                    (linkedLibraryFilmId || resolvedLibraryFilmId)
                ) {
                    try {
                        const cloneResult = await instanceFilmsApi.cloneFromLibrary(projectFilmId);
                        if (cloneResult?.cloned) {
                            // Reload instance data after clone
                            [instanceScenes, instanceTracks] = await Promise.all([
                                instanceFilmsApi.scenes.getAll(projectFilmId),
                                instanceFilmsApi.tracks.getAll(projectFilmId),
                            ]);
                        }
                    } catch (cloneErr) {
                        console.warn("Auto-clone from library failed:", cloneErr);
                    }
                }

                // 3. Transform instance scenes → TimelineScene shape
                const rawScenes = (instanceScenes || []).map((s: any, idx: number) => ({
                    id: s.id as number,
                    name: (s.name as string) || `Scene ${idx + 1}`,
                    duration: (s.duration_seconds as number) ?? 60,
                    scene_type: "video" as const,
                    scene_mode: s.mode ?? null,
                    start_time: 0,
                    track_id: 0,
                    color: getSceneColorByType?.("video") ?? "#4a90d9",
                    order_index: (s.order_index as number) ?? idx,
                    scene_template_id: s.scene_template_id ?? null,
                    scene_template_type: s.template?.type ?? s.mode ?? null,
                    template: s.template ?? null,
                    shot_count: s.shot_count ?? null,
                    duration_seconds: s.duration_seconds ?? null,
                    recording_setup: s.recording_setup ?? null,
                    scene_music: s.scene_music ?? null,
                    subjects: s.subjects ?? [],
                    moments: ((s.moments as any[]) || []).map((m: any) => ({
                        id: m.id as number,
                        name: (m.name as string) || "Moment",
                        description: m.description ?? null,
                        duration: (m.duration as number) ?? 60,
                        order_index: (m.order_index as number) ?? 0,
                        recording_setup: m.recording_setup ?? null,
                        moment_music: m.moment_music ?? null,
                        project_activity_moment_id: m.project_activity_moment_id ?? null,
                        source_moment_id: m.source_moment_id ?? null,
                        link_state: m.link_state ?? null,
                    })),
                    beats: ((s.beats as any[]) || []).map((b: any) => ({
                        id: b.id as number,
                        film_scene_id: s.id as number,
                        name: (b.name as string) || "Beat",
                        duration_seconds: (b.duration_seconds as number) ?? 10,
                        order_index: (b.order_index as number) ?? 0,
                        shot_count: b.shot_count ?? null,
                        notes: b.notes ?? null,
                        description: b.notes ?? null,
                        project_activity_moment_id: b.project_activity_moment_id ?? null,
                        source_beat_id: b.source_beat_id ?? null,
                        source_moment_id: b.source_moment_id ?? null,
                        link_state: b.link_state ?? null,
                        created_at: b.created_at ?? new Date().toISOString(),
                        updated_at: b.updated_at ?? new Date().toISOString(),
                    })),
                }));

                // Enrich scenes with beats (same as library page)
                let enrichedScenes: TimelineScene[];
                try {
                    enrichedScenes = await enrichScenesWithBeats(rawScenes);
                } catch {
                    enrichedScenes = rawScenes;
                }
                enrichedScenes.sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));

                // 4. Transform tracks
                const transformedTracks = (instanceTracks || [])
                    .map((t: any) => transformBackendTrack(t))
                    .sort((a: any, b: any) => (a.order_index || 0) - (b.order_index || 0));

                // 5. Build a synthetic Film object if library load failed
                if (!filmData) {
                    filmData = {
                        id: projectFilmId,
                        name: `Instance Film #${projectFilmId}`,
                        brand_id: currentBrand.id,
                        film_type: FilmType.FEATURE,
                        created_at: new Date().toISOString(),
                        updated_at: new Date().toISOString(),
                        scenes: enrichedScenes as any,
                        tracks: transformedTracks as any,
                    };
                }

                setFilm(filmData);
                setFilmScenes(enrichedScenes);
                setTracks(transformedTracks);
                setLayers(layersData || []);

                // 6. Load subject templates
                await loadTemplates();
            } catch (err) {
                const msg = err instanceof Error ? err.message : "Failed to load film data";
                console.error("Failed to load instance film data:", err);
                setError(msg);
            } finally {
                setLoading(false);
            }
        };

        init();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [projectFilmId, currentBrand]);

    // ── Load equipment assignments ──────────────────────────────────
    useEffect(() => {
        if (!libraryFilmId) return;
        let isMounted = true;
        const loadAssignments = async () => {
            try {
                const assignments = await filmsApi.equipmentAssignments.getAll(libraryFilmId);
                if (isMounted) {
                    setEquipmentAssignmentsBySlot(buildAssignmentsBySlot(assignments));
                }
            } catch (err) {
                console.error("Failed to load equipment assignments:", err);
            }
        };
        loadAssignments();
        return () => { isMounted = false; };
    }, [libraryFilmId]);

    // ── Navigation ──────────────────────────────────────────────────
    const handleBack = useCallback(() => {
        if (projectId) {
            router.push(`/projects/${projectId}`);
        } else if (inquiryId) {
            router.push(`/inquiries/${inquiryId}`);
        } else {
            router.back();
        }
    }, [router, projectId, inquiryId]);

    // ── Render: right panel (shared with library film page) ────────────────────────────────
    const rightPanel = film ? (
        <FilmRightPanel
            film={film}
            filmId={filmIdForLibrary}
            packageId={linkedPackageId ? Number(linkedPackageId) : null}
            subjects={subjects}
            subjectTemplates={subjectTemplates}
            layers={layers}
            scenes={filmScenes}
            onEquipmentChange={handleEquipmentChange}
            onEquipmentAssignmentsChange={setEquipmentAssignmentsBySlot}
            onAddSubject={handleAddSubject}
            onDeleteSubject={handleDeleteSubject}
            onSaveFilm={handleSaveFilm}
            libraryLocked
        />
    ) : null;

    const packageAlert = linkedPackageId ? (
        <Stack spacing={1} sx={{ px: 2, pt: 2 }}>
            <Alert severity="info">
                This film is an instance copy linked to a package.{' '}
                {linkedPackageHref && (
                    <Link href={linkedPackageHref} underline="hover">
                        View package
                    </Link>
                )}
            </Alert>
        </Stack>
    ) : null;

    // ── Main render ─────────────────────────────────────────────────
    return (
        <FilmEditorShell
            loading={loading}
            error={error}
            filmReady={!!film}
            onBack={handleBack}
            packageAlert={packageAlert}
        >
            <FilmApiProvider filmApi={filmApi}>
                <Box sx={{ px: 2, pt: 2 }}>
                    <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#94a3b8', mb: 0.5 }}>
                        Shot list
                    </Typography>
                    <WeddingShotList projectFilmId={projectFilmId} />
                </Box>
                <ContentBuilder
                    filmId={projectFilmId}
                    film={film!}
                    initialScenes={filmScenes}
                    initialTracks={tracks}
                    onSave={handleSave}
                    onSaveFilmName={handleSaveFilm}
                    readOnly={false}
                    rightPanel={rightPanel}
                    packageId={linkedPackageId ? Number(linkedPackageId) : undefined}
                    linkedActivityId={linkedActivityId ? Number(linkedActivityId) : undefined}
                    instanceOwnerType={mode}
                    instanceOwnerId={mode === "inquiry" ? (inquiryId ? Number(inquiryId) : null) : (projectId ? Number(projectId) : null)}
                    equipmentConfig={equipmentSummary || undefined}
                    equipmentAssignmentsBySlot={equipmentAssignmentsBySlot}
                    filmApi={filmApi}
                />
            </FilmApiProvider>
        </FilmEditorShell>
    );
}
