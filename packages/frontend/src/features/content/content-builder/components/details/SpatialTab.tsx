'use client';

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Box, Typography, CircularProgress, IconButton, Tooltip } from '@mui/material';
import MapRoundedIcon from '@mui/icons-material/MapRounded';
import FitScreenRoundedIcon from '@mui/icons-material/FitScreenRounded';
import VideocamRoundedIcon from '@mui/icons-material/VideocamRounded';
import VideocamOffRoundedIcon from '@mui/icons-material/VideocamOffRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import PersonOffRoundedIcon from '@mui/icons-material/PersonOffRounded';
import CenterFocusStrongRoundedIcon from '@mui/icons-material/CenterFocusStrongRounded';
import { useSpaceSlotsByActivity, useSpaceSlotsByPackage, useUpdateSlotCameraPosition, useUpdateSlotSubjectPosition, useUpsertSlotMomentCamera, useUpsertSlotMomentSubject, useAimSlotCameras } from '@/features/workflow/locations/hooks/useSpaceSlotSpatial';
import { SpaceSlotOverlay } from '@/features/workflow/locations/components/floor-plan/components/Panels/SpaceSlotOverlay';
import { useContentBuilder } from '../../context/ContentBuilderContext';
import { GlowBorderOverlay } from '../shared/ShimmerOverlay';
import { ConflictListPanel } from './ConflictListPanel';
import { buildFramingSubjectsFromSlot, buildLiveCoverageFromSlot } from '@/features/workflow/locations/utils/camera-framing';
import { computeFraming } from '@projectflo/shared';

interface SpatialTabProps {
    sceneId: number | null;
    activityId?: number | null;
    packageId?: number | null;
    /** SceneMoment.id — used when aiming cameras after a drag. */
    momentId?: number | null;
    /** PackageActivityMoment.id — FK for SpaceSlotMomentSubject / SpaceSlotMomentCamera. */
    packageMomentId?: number | null;
    momentName?: string | null;
    sceneName?: string | null;
}

/**
 * Film-builder floor plan: package space slot is the live coverage board.
 * Cameras, FOV cones, and people are edited on the slot. Geometry is computed
 * on the canvas — not from scene-position caches or generated storyboards.
 */
const isCeremonyLike = (value?: string | null) => /ceremon/i.test(value ?? "");

export const SpatialTab: React.FC<SpatialTabProps> = ({ sceneId, activityId, packageId, momentId, packageMomentId, momentName, sceneName }) => {
    const { aiBlockingPending, equipmentAssignmentsBySlot, tracks, selectedCameraId, selectedCameraSubjectIds, cameraSubjectsByCamNum, setSelectedCameraId, setSelectedCameraSubjectIds, currentMoment } = useContentBuilder();
    const containerRef = useRef<HTMLDivElement>(null);
    const [containerSize, setContainerSize] = useState({ width: 260, height: 400 });
    const [lockCameras, setLockCameras] = useState(false);
    const [lockSubjects, setLockSubjects] = useState(false);
    const [optimisticShotByCamNum, setOptimisticShotByCamNum] = useState<Record<number, string>>({});
    const [canvasControls, setCanvasControls] = useState<{ fitToView: () => void; isZoomed: boolean } | null>(null);

    const handleControlsReady = useCallback((controls: { fitToView: () => void; isZoomed: boolean }) => {
        setCanvasControls(controls);
    }, []);

    const { data: activitySpaceSlots, isLoading: activitySlotsLoading } = useSpaceSlotsByActivity(
        activityId ?? undefined
    );
    const { data: packageSpaceSlots, isLoading: packageSlotsLoading } = useSpaceSlotsByPackage(
        packageId ?? undefined
    );
    const primarySpaceSlot = React.useMemo(() => {
        if (activitySpaceSlots?.length) return activitySpaceSlots[0];
        if (!packageSpaceSlots?.length) return null;
        if (activityId) {
            const matched = packageSpaceSlots.find((slot) =>
                ((slot as unknown as { activity_assignments?: Array<{ package_activity_id?: number }> }).activity_assignments || []).some((a) => a.package_activity_id === activityId),
            );
            if (matched) return matched;
        }
        if (isCeremonyLike(sceneName) || isCeremonyLike(momentName)) {
            const ceremonySlot = packageSpaceSlots.find((slot) => isCeremonyLike(slot.label));
            if (ceremonySlot) return ceremonySlot;
        }
        return packageSpaceSlots[0];
    }, [activitySpaceSlots, packageSpaceSlots, activityId, sceneName, momentName]);

    const hasSpaceSlotSpatial = !!primarySpaceSlot;
    const cameraTrackCount = React.useMemo(
        () => tracks.filter((track) => (track.track_type || '').toLowerCase() === 'video').length,
        [tracks],
    );

    const shotTypeByCamNum = React.useMemo(() => {
        const map: Record<number, string | null> = {};
        const assignments = (currentMoment as { recording_setup?: { camera_assignments?: Array<{ track_id: number; shot_type?: string | null }> } } | null)
            ?.recording_setup?.camera_assignments ?? [];
        for (const assignment of assignments) {
            const track = tracks.find((t) => Number(t.id) === assignment.track_id);
            const numMatch = (track?.name ?? '').match(/\d+/);
            const camNum = numMatch ? parseInt(numMatch[0], 10) : 0;
            if (camNum > 0) {
                map[camNum] = assignment.shot_type ?? null;
            }
        }
        return map;
    }, [currentMoment, tracks]);

    const shotCouplingByCamNum = React.useMemo(() => {
        const map: Record<number, string | null> = {};
        const assignments = (currentMoment as { recording_setup?: { camera_assignments?: Array<{ track_id: number; shot_coupling?: string | null }> } } | null)
            ?.recording_setup?.camera_assignments ?? [];
        for (const assignment of assignments) {
            const track = tracks.find((t) => Number(t.id) === assignment.track_id);
            const numMatch = (track?.name ?? '').match(/\d+/);
            const camNum = numMatch ? parseInt(numMatch[0], 10) : 0;
            if (camNum > 0) {
                map[camNum] = assignment.shot_coupling ?? null;
            }
        }
        return map;
    }, [currentMoment, tracks]);

    const effectiveShotTypeByCamNum = React.useMemo(
        () => ({ ...shotTypeByCamNum, ...optimisticShotByCamNum }),
        [shotTypeByCamNum, optimisticShotByCamNum],
    );

    React.useEffect(() => {
        setOptimisticShotByCamNum({});
    }, [momentId, packageMomentId]);

    const isLoading =
        (activityId ? activitySlotsLoading : false) ||
        (packageId ? packageSlotsLoading : false);

    const updateSlotCamera = useUpdateSlotCameraPosition();
    const updateSlotSubject = useUpdateSlotSubjectPosition();
    const upsertSlotMomentCamera = useUpsertSlotMomentCamera();
    const upsertSlotMomentSubject = useUpsertSlotMomentSubject();
    const aimSlotCameras = useAimSlotCameras();

    const liveCoverage = React.useMemo(() => {
        if (!primarySpaceSlot) {
            return { issues: [], missedSubjectIds: [] as number[], misalignedCameraNumbers: [] as number[] };
        }
        return buildLiveCoverageFromSlot({
            spaceSlot: primarySpaceSlot,
            packageMomentId,
            cameraSubjectIdsByCamNum: cameraSubjectsByCamNum,
        });
    }, [primarySpaceSlot, packageMomentId, cameraSubjectsByCamNum]);

    const selectedIssue = selectedCameraId
        ? liveCoverage.issues.find((issue) => issue.cameraNumber === selectedCameraId) ?? null
        : null;
    const overlayMissedIds = selectedCameraId
        ? (selectedIssue?.missedSubjectIds ?? [])
        : liveCoverage.missedSubjectIds;
    const overlayGoldIds = selectedCameraId
        ? (cameraSubjectsByCamNum[selectedCameraId] ?? []).filter((id) => !overlayMissedIds.includes(id))
        : selectedCameraSubjectIds;
    const conflictCameraNumbers = liveCoverage.issues
        .filter((issue) => issue.missedSubjectIds.length > 0)
        .map((issue) => issue.cameraNumber);

    const canAim = Boolean(primarySpaceSlot && packageMomentId && momentId);
    const aimIsRelevant = selectedCameraId
        ? Boolean(selectedIssue?.isMisaligned)
        : liveCoverage.misalignedCameraNumbers.length > 0;

    const handleSlotCameraMove = useCallback(
        (positionId: number, x: number, y: number, rotation: number) => {
            if (primarySpaceSlot) {
                const cam = primarySpaceSlot.camera_positions?.find((row) => row.id === positionId);
                if (cam) {
                    const cameraNumber = cam.order_index + 1;
                    const framing = computeFraming({
                        camera: {
                            x,
                            y,
                            rotation,
                            fovDegrees: cam.fov_angle ?? 60,
                        },
                        subjects: buildFramingSubjectsFromSlot(primarySpaceSlot, packageMomentId),
                        subjectIds: cameraSubjectsByCamNum[cameraNumber] ?? [],
                        currentShotType: shotTypeByCamNum[cameraNumber],
                        shotCoupling: shotCouplingByCamNum[cameraNumber],
                    });
                    if (framing.shouldPersistShot) {
                        setOptimisticShotByCamNum((prev) => ({
                            ...prev,
                            [cameraNumber]: framing.resolvedShot,
                        }));
                    }
                }
            }

            if (packageMomentId) {
                upsertSlotMomentCamera.mutate({
                    cameraPositionId: positionId,
                    momentId: packageMomentId,
                    sceneMomentId: momentId ?? undefined,
                    x,
                    y,
                    rotation,
                });
            } else {
                updateSlotCamera.mutate({
                    id: positionId,
                    sceneMomentId: momentId ?? undefined,
                    x,
                    y,
                    rotation,
                });
            }
        },
        [updateSlotCamera, upsertSlotMomentCamera, packageMomentId, momentId, primarySpaceSlot, cameraSubjectsByCamNum, shotTypeByCamNum, shotCouplingByCamNum],
    );

    const handleSlotSubjectMove = useCallback(
        (positionId: number, x: number, y: number) => {
            if (packageMomentId) {
                upsertSlotMomentSubject.mutate({
                    subjectPositionId: positionId,
                    momentId: packageMomentId,
                    x,
                    y,
                    sceneMomentId: momentId ?? undefined,
                });
                return;
            }
            updateSlotSubject.mutate({
                id: positionId,
                x,
                y,
                sceneMomentId: momentId ?? undefined,
            });
        },
        [packageMomentId, momentId, upsertSlotMomentSubject, updateSlotSubject],
    );

    const handleAimCameras = useCallback(() => {
        if (!primarySpaceSlot || !packageMomentId || !momentId) return;
        const onlyCameraPositionIds = selectedIssue
            ? [selectedIssue.cameraPositionId]
            : undefined;
        aimSlotCameras.mutate({
            slotId: primarySpaceSlot.id,
            packageMomentId,
            sceneMomentId: momentId,
            onlyCameraPositionIds,
        });
    }, [primarySpaceSlot, packageMomentId, momentId, selectedIssue, aimSlotCameras]);

    const handleFloorPlanCameraSelect = useCallback(
        (cameraNumber: number) => {
            if (selectedCameraId === cameraNumber) {
                setSelectedCameraId(null);
                setSelectedCameraSubjectIds([]);
                return;
            }
            const subjectIds = cameraSubjectsByCamNum[cameraNumber] ?? [];
            setSelectedCameraId(cameraNumber);
            setSelectedCameraSubjectIds(subjectIds);
        },
        [cameraSubjectsByCamNum, selectedCameraId, setSelectedCameraId, setSelectedCameraSubjectIds],
    );

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (entry) {
                setContainerSize({
                    width: Math.floor(entry.contentRect.width),
                    height: Math.floor(entry.contentRect.height),
                });
            }
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [isLoading, hasSpaceSlotSpatial]);

    if (!sceneId) {
        return (
            <Box
                sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: '100%',
                    gap: 1,
                    py: 4,
                }}
            >
                <MapRoundedIcon sx={{ fontSize: 32, color: 'rgba(255,255,255,0.15)' }} />
                <Typography sx={{ color: 'rgba(255,255,255,0.3)', fontSize: '0.78rem', textAlign: 'center' }}>
                    Scrub the playback cursor over a scene to view the floor plan
                </Typography>
            </Box>
        );
    }

    if (isLoading) {
        return (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                <CircularProgress size={24} sx={{ color: 'rgba(255,255,255,0.3)' }} />
            </Box>
        );
    }

    return (
        <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <GlowBorderOverlay active={aiBlockingPending} label="AI Blocking">
            <Box ref={containerRef} sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                {hasSpaceSlotSpatial ? (
                    <SpaceSlotOverlay
                        spaceSlot={primarySpaceSlot}
                        width={containerSize.width}
                        height={containerSize.height}
                        isEditing
                        momentId={packageMomentId ?? null}
                        lockCameras={lockCameras}
                        lockSubjects={lockSubjects}
                        equipmentAssignmentsBySlot={equipmentAssignmentsBySlot}
                        cameraTrackCount={cameraTrackCount}
                        cameraSubjectIdsByCamNum={cameraSubjectsByCamNum}
                        shotTypeByCamNum={effectiveShotTypeByCamNum}
                        shotCouplingByCamNum={shotCouplingByCamNum}
                        selectedCameraNumber={selectedCameraId}
                        onCameraMove={handleSlotCameraMove}
                        onSubjectMove={handleSlotSubjectMove}
                        onControlsReady={handleControlsReady}
                        selectedCameraSubjectIds={overlayGoldIds}
                        missedSubjectIds={overlayMissedIds}
                        conflictCameraNumbers={conflictCameraNumbers}
                        onCameraSelect={handleFloorPlanCameraSelect}
                        fillViewport
                        hideLabels
                        compactSubjectLabels
                    />
                ) : (
                    <Box
                        sx={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            height: '100%',
                            gap: 1,
                            py: 4,
                        }}
                    >
                        <MapRoundedIcon sx={{ fontSize: 28, color: 'rgba(255,255,255,0.12)' }} />
                        <Typography sx={{ color: 'rgba(255,255,255,0.25)', fontSize: '0.75rem', textAlign: 'center' }}>
                            No floor plan yet
                        </Typography>
                        <Typography sx={{ color: 'rgba(255,255,255,0.15)', fontSize: '0.65rem', textAlign: 'center', maxWidth: 200 }}>
                            Assign a space to this activity to block cameras and people
                        </Typography>
                    </Box>
                )}
            </Box>
            </GlowBorderOverlay>

            <ConflictListPanel issues={liveCoverage.issues} />

            {hasSpaceSlotSpatial && (
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 0.5,
                        pt: 0.5,
                        pb: 0.25,
                        flexShrink: 0,
                    }}
                >
                    <Tooltip title="Fit to screen" placement="top" arrow>
                        <span>
                            <IconButton
                                size="small"
                                disabled={!canvasControls?.isZoomed}
                                onClick={() => canvasControls?.fitToView()}
                                sx={{
                                    width: 26, height: 26, borderRadius: 1,
                                    color: canvasControls?.isZoomed ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.15)',
                                    '&:hover': { bgcolor: 'rgba(255,255,255,0.06)' },
                                }}
                            >
                                <FitScreenRoundedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                        </span>
                    </Tooltip>

                    <Box sx={{ width: 1, height: 14, bgcolor: 'rgba(255,255,255,0.06)', mx: 0.25 }} />

                    <Tooltip title={lockCameras ? 'Unlock cameras' : 'Lock cameras'} placement="top" arrow>
                        <IconButton
                            size="small"
                            onClick={() => setLockCameras((v) => !v)}
                            sx={{
                                width: 26, height: 26, borderRadius: 1,
                                color: lockCameras ? '#2979FF' : 'rgba(255,255,255,0.3)',
                                bgcolor: lockCameras ? 'rgba(41,121,255,0.12)' : 'transparent',
                                '&:hover': { bgcolor: lockCameras ? 'rgba(41,121,255,0.18)' : 'rgba(255,255,255,0.06)' },
                            }}
                        >
                            {lockCameras ? <VideocamOffRoundedIcon sx={{ fontSize: 15 }} /> : <VideocamRoundedIcon sx={{ fontSize: 15 }} />}
                        </IconButton>
                    </Tooltip>

                    <Tooltip title={lockSubjects ? 'Unlock people' : 'Lock people'} placement="top" arrow>
                        <IconButton
                            size="small"
                            onClick={() => setLockSubjects((v) => !v)}
                            sx={{
                                width: 26, height: 26, borderRadius: 1,
                                color: lockSubjects ? '#E84A7A' : 'rgba(255,255,255,0.3)',
                                bgcolor: lockSubjects ? 'rgba(232,74,122,0.12)' : 'transparent',
                                '&:hover': { bgcolor: lockSubjects ? 'rgba(232,74,122,0.18)' : 'rgba(255,255,255,0.06)' },
                            }}
                        >
                            {lockSubjects ? <PersonOffRoundedIcon sx={{ fontSize: 15 }} /> : <PersonRoundedIcon sx={{ fontSize: 15 }} />}
                        </IconButton>
                    </Tooltip>

                    <Box sx={{ width: 1, height: 14, bgcolor: 'rgba(255,255,255,0.06)', mx: 0.25 }} />

                    <Tooltip
                        title={
                            !canAim
                                ? 'Scrub to a moment to aim cameras at their targets'
                                : selectedCameraId
                                    ? 'Aim this camera at its targets'
                                    : 'Aim cameras at their targets'
                        }
                        placement="top"
                        arrow
                    >
                        <span>
                            <IconButton
                                size="small"
                                disabled={!canAim || !aimIsRelevant || aimSlotCameras.isPending}
                                onClick={handleAimCameras}
                                sx={{
                                    width: 26, height: 26, borderRadius: 1,
                                    color: aimIsRelevant && canAim ? '#F6C445' : 'rgba(255,255,255,0.18)',
                                    bgcolor: aimIsRelevant && canAim ? 'rgba(246,196,69,0.12)' : 'transparent',
                                    '&:hover': { bgcolor: 'rgba(246,196,69,0.18)' },
                                }}
                            >
                                {aimSlotCameras.isPending
                                    ? <CircularProgress size={12} sx={{ color: '#F6C445' }} />
                                    : <CenterFocusStrongRoundedIcon sx={{ fontSize: 15 }} />}
                            </IconButton>
                        </span>
                    </Tooltip>
                </Box>
            )}
        </Box>
    );
};
