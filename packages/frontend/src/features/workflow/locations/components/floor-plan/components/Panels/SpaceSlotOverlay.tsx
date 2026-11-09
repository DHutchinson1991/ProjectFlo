'use client';

import React, { useEffect, useCallback, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import ViewInArRoundedIcon from '@mui/icons-material/ViewInArRounded';
import { Rect } from 'fabric';
import { useFloorPlanCanvas } from '../Canvas/useFloorPlanCanvas';
import { createFabricObject, createChairRowParts, createCameraMarker, createSubjectMarker, createZoneOverlay, createZoneLabel, createFovCone, createFocalDistanceRings, createSeatHotspot } from '../Renderers/objectFactory';
import type { PackageSpaceSlot } from '../../../../types/floor-plan.types';
import { getEquipmentShortLabelForTrackName } from '@/features/content/films/utils/equipmentAssignments';
import type { FilmEquipmentAssignmentsBySlot } from '@/features/content/films/types/film-equipment.types';
import {
    buildFramingSubjectsFromSlot,
    computeCameraShotBadge,
} from '../../../../utils/camera-framing';
import { computeFraming, focalDistanceRingRadii, type FramingSubject, computeSeatCentersForChairRow, findNearestChairSeatMeta, formatCeremonySeatLabel } from '@projectflo/shared';
import type { Group } from 'fabric';

type SeatHoverState = {
    left: number;
    top: number;
    seatLabel: string;
    occupant: string;
};

function chairSeatKey(side: 'L' | 'R', rowIndex: number, seatIndex: number) {
    return `${side}:${rowIndex}:${seatIndex}`;
}

function listChairSeats(objects: PackageSpaceSlot['objects']) {
    const seats: Array<{
        x: number;
        y: number;
        side: 'L' | 'R';
        rowIndex: number;
        seatIndex: number;
    }> = [];
    for (const object of objects) {
        if (object.object_type !== 'CHAIR_ROW') continue;
        const meta = (object.metadata ?? {}) as Record<string, unknown>;
        const cx = object.x + object.width / 2;
        const side: 'L' | 'R' = meta.side === 'R' || meta.side === 'L'
            ? meta.side
            : cx < 500 ? 'L' : 'R';
        const rowIndex = Number.isFinite(Number(meta.row_index)) ? Number(meta.row_index) : 0;
        const centers = computeSeatCentersForChairRow(object);
        centers.forEach((center, seatIndex) => {
            seats.push({ x: center.x, y: center.y, side, rowIndex, seatIndex });
        });
    }
    return seats;
}

interface SpaceSlotOverlayProps {
    spaceSlot: PackageSpaceSlot | null;
    width: number;
    height: number;
    /** When true, camera/subject markers become draggable. */
    isEditing?: boolean;
    /** Current moment ID — when set, positions merge with moment_overrides on camera/subject positions. */
    momentId?: number | null;
    /** Lock cameras — prevents user dragging */
    lockCameras?: boolean;
    /** Lock subjects — prevents user dragging */
    lockSubjects?: boolean;
    /** Film-level equipment assignments by slot key, used to derive dynamic camera labels. */
    equipmentAssignmentsBySlot?: FilmEquipmentAssignmentsBySlot;
    /** Active film video track count; extra stale package cameras are hidden past this limit. */
    cameraTrackCount?: number;
    /** Hide camera markers/FOV cones when the floor plan is used outside film blocking. */
    showCameras?: boolean;
    /** Keep the canvas viewport at the full provided width/height while fitting the plan within contentMaxSize. */
    fillViewport?: boolean;
    /** Initial maximum rendered plan size inside a larger viewport. Wheel zoom can grow beyond this inside the viewport. */
    contentMaxSize?: number;
    /** Background for the full viewport outside the centered plan frame. */
    viewportBackgroundColor?: string;
    /** Called when a camera marker is dragged to a new position. Receives the position row ID. */
    onCameraMove?: (positionId: number, x: number, y: number, rotation: number) => void;
    /** Called when a subject marker is dragged to a new position. Receives the position row ID. */
    onSubjectMove?: (positionId: number, x: number, y: number) => void;
    /** Expose fitToView + isZoomed + hand-pan controls to parent */
    onControlsReady?: (controls: { fitToView: () => void; isZoomed: boolean; isPanMode: boolean; togglePanMode: () => void }) => void;
    /** Suppress all text labels (zone labels, LABEL-type objects). Day Designer read-only usage only. */
    hideLabels?: boolean;
    /** Show subject name labels only for highlighted/selected subjects (reduces floor-plan clutter). */
    compactSubjectLabels?: boolean;
    /** Subject IDs targeted by selected camera (for highlighting with gold glow) */
    selectedCameraSubjectIds?: number[];
    /** Called when a camera marker is clicked/selected on the canvas. Receives the camera number (1-based, e.g. 1 = "Cam 1"). */
    onCameraSelect?: (cameraNumber: number) => void;
    /** Subject role IDs to show with the same highlight ring as camera-targeted subjects (e.g. Day Designer selection). */
    highlightSubjectRoleIds?: readonly number[];
    /** Called when a subject marker is clicked without dragging (Day Designer). Receives subject role id. */
    onSubjectSelect?: (subjectRoleId: number) => void;
    /** Camera number (1-based) → editorial subject IDs for shot-size inference. */
    cameraSubjectIdsByCamNum?: Record<number, number[]>;
    /** Camera number → persisted assignment shot type (for pinned vs linked coupling). */
    shotTypeByCamNum?: Record<number, string | null | undefined>;
    /** Camera number → explicit shot coupling override (LINKED / PINNED). */
    shotCouplingByCamNum?: Record<number, string | null | undefined>;
    /** Selected camera number (1-based) — shows focal distance rings when set. */
    selectedCameraNumber?: number | null;
    /** Subject IDs targeted by a camera but outside its FOV (amber ring). */
    missedSubjectIds?: number[];
    /** Camera numbers whose FOV currently misses at least one target. */
    conflictCameraNumbers?: number[];
}

/**
 * Coverage overlay for PackageSpaceSlot floor plans.
 * Renders objects, cameras, FOV cones, and people on a Fabric.js canvas.
 * Used in the film builder as the live blocking / coverage board.
 */
export const SpaceSlotOverlay: React.FC<SpaceSlotOverlayProps> = ({
    spaceSlot,
    width,
    height,
    isEditing = false,
    momentId,
    lockCameras = false,
    lockSubjects = false,
    equipmentAssignmentsBySlot,
    cameraTrackCount,
    showCameras = true,
    fillViewport = false,
    contentMaxSize,
    viewportBackgroundColor,
    onCameraMove,
    onSubjectMove,
    onControlsReady,
    selectedCameraSubjectIds = [],
    onCameraSelect,
    highlightSubjectRoleIds = [],
    onSubjectSelect,
    hideLabels = false,
    compactSubjectLabels = false,
    cameraSubjectIdsByCamNum = {},
    shotTypeByCamNum = {},
    shotCouplingByCamNum = {},
    selectedCameraNumber = null,
    missedSubjectIds = [],
    conflictCameraNumbers = [],
}) => {
    const canvasW = spaceSlot?.canvas_width ?? 1000;
    const canvasH = spaceSlot?.canvas_height ?? 1000;
    const baseScale = Math.min(width / canvasW, height / canvasH);
    const cappedScale = contentMaxSize
        ? Math.min(baseScale, contentMaxSize / Math.max(canvasW, canvasH))
        : baseScale;
    const scale = cappedScale;
    const contentW = Math.floor(canvasW * scale);
    const contentH = Math.floor(canvasH * scale);
    const displayW = fillViewport ? Math.floor(width) : contentW;
    const displayH = fillViewport ? Math.floor(height) : contentH;
    const fitOffsetX = fillViewport ? Math.floor((displayW - contentW) / 2) : 0;
    const fitOffsetY = fillViewport ? Math.floor((displayH - contentH) / 2) : 0;
    const fitViewportTransform: [number, number, number, number, number, number] = [1, 0, 0, 1, fitOffsetX, fitOffsetY];

    // Stable refs for callbacks
    const onCameraMoveRef = useRef(onCameraMove);
    const onSubjectMoveRef = useRef(onSubjectMove);
    const getCanvasRef = useRef<() => import('fabric').Canvas | null>(() => null);
    onCameraMoveRef.current = onCameraMove;
    onSubjectMoveRef.current = onSubjectMove;

    // Stable ref for scale so the callback can convert display → logical coords
    const scaleRef = useRef(scale);
    scaleRef.current = scale;
    const [seatHover, setSeatHover] = useState<SeatHoverState | null>(null);

    const framingSubjectsRef = useRef<FramingSubject[]>([]);
    const cameraSubjectIdsRef = useRef(cameraSubjectIdsByCamNum);
    const shotTypeByCamRef = useRef(shotTypeByCamNum);
    const shotCouplingByCamRef = useRef(shotCouplingByCamNum);
    const spaceSlotRef = useRef(spaceSlot);
    const momentIdRef = useRef(momentId);
    framingSubjectsRef.current = spaceSlot
        ? buildFramingSubjectsFromSlot(spaceSlot, momentId)
        : [];
    cameraSubjectIdsRef.current = cameraSubjectIdsByCamNum;
    shotTypeByCamRef.current = shotTypeByCamNum;
    shotCouplingByCamRef.current = shotCouplingByCamNum;
    spaceSlotRef.current = spaceSlot;
    momentIdRef.current = momentId;

    const updateCameraShotBadge = useCallback((marker: Group, cameraNumber: number) => {
        const slot = spaceSlotRef.current;
        if (!slot) return;
        const cam = slot.camera_positions?.find((row) => row.order_index + 1 === cameraNumber);
        if (!cam) return;

        let cx = marker.left ?? cam.x;
        let cy = marker.top ?? cam.y;
        let cRot = marker.angle ?? cam.rotation;
        let fov = cam.fov_angle;
        const pkgMomentId = momentIdRef.current;
        if (pkgMomentId) {
            const override = cam.moment_overrides?.find((o) => o.moment_id === pkgMomentId);
            if (override) {
                cx = (marker.left ?? override.x * scaleRef.current) / scaleRef.current;
                cy = (marker.top ?? override.y * scaleRef.current) / scaleRef.current;
                cRot = marker.angle ?? override.rotation ?? cRot;
                if (override.fov_angle != null) fov = override.fov_angle;
            }
        } else {
            cx = (marker.left ?? 0) / (scaleRef.current || 1);
            cy = (marker.top ?? 0) / (scaleRef.current || 1);
        }

        const badge = computeCameraShotBadge({
            camera: { x: cx, y: cy, rotation: cRot, fov_angle: fov },
            subjects: framingSubjectsRef.current,
            subjectIds: cameraSubjectIdsRef.current[cameraNumber] ?? [],
            currentShotType: shotTypeByCamRef.current[cameraNumber],
            shotCoupling: shotCouplingByCamRef.current[cameraNumber],
        });

        const objects = marker.getObjects();
        const badgeObj = objects.find((o) => o.data?.type === 'shot-badge');
        if (badgeObj && 'set' in badgeObj) {
            (badgeObj as { set: (key: string, value: unknown) => void }).set('text', badge);
            marker.set('angle', cRot);
            marker.canvas?.requestRenderAll();
        }
    }, []);

    const handleObjectModified = useCallback(() => {
        const canvas = getCanvasRef.current();
        if (!canvas) return;
        const active = canvas.getActiveObject();
        if (!active?.data) return;
        const d = active.data;
        const s = scaleRef.current || 1;
        if (d.type === 'camera' && d.positionId && onCameraMoveRef.current) {
            onCameraMoveRef.current(d.positionId, (active.left ?? 0) / s, (active.top ?? 0) / s, active.angle ?? 0);
        } else if (d.type === 'subject' && d.positionId && onSubjectMoveRef.current) {
            let x = (active.left ?? 0) / s;
            let y = (active.top ?? 0) / s;
            const chairObjects = (spaceSlotRef.current?.objects ?? []).filter((object) => object.object_type === 'CHAIR_ROW');
            if (chairObjects.length > 0) {
                const snap = findNearestChairSeatMeta(chairObjects, x, y);
                if (snap.meta && snap.nearestDistance <= 36) {
                    x = snap.x;
                    y = snap.y;
                    active.set({ left: x * s, top: y * s });
                    active.setCoords();
                    canvas.requestRenderAll();
                }
            }
            onSubjectMoveRef.current(d.positionId, x, y);
        }
    }, []);

    const { canvasRef, getCanvas, isReady, isZoomed, fitToView, isPanMode, togglePanMode } = useFloorPlanCanvas({
        width: displayW,
        height: displayH,
        readOnly: !isEditing,
        onObjectModified: isEditing ? handleObjectModified : undefined,
        fitViewportTransform,
    });
    getCanvasRef.current = getCanvas;

    // Push controls to parent
    useEffect(() => {
        onControlsReady?.({ fitToView, isZoomed, isPanMode, togglePanMode });
    }, [fitToView, isZoomed, isPanMode, togglePanMode, onControlsReady]);

    const renderAll = useCallback(() => {
        const canvas = getCanvas();
        if (!canvas || !spaceSlot) return;

        canvas.clear();
        canvas.backgroundColor = fillViewport ? (viewportBackgroundColor ?? 'transparent') : '#F4F1EA';

        // Scale factor: map logical coords (1000×800) → display pixels
        // We scale coordinates, NOT the viewport, so fonts/shapes stay readable.
        const s = scale;

        if (fillViewport) {
            canvas.add(new Rect({
                left: 0,
                top: 0,
                width: canvasW * s,
                height: canvasH * s,
                fill: '#F4F1EA',
                stroke: 'rgba(222,211,194,0.65)',
                strokeWidth: 1,
                rx: 8,
                ry: 8,
                selectable: false,
                evented: false,
                data: { type: 'plan-frame' },
            }));
        }

        // 0. Zone overlays (background layer — rendered first)
        const zones = spaceSlot.zones ?? [];
        zones.forEach((zone) => {
            const overlay = createZoneOverlay(zone, s);
            canvas.add(overlay);
            if (!hideLabels) {
                const label = createZoneLabel(zone, s);
                canvas.add(label);
            }
        });

        // 1. Space slot objects (furniture, walls, etc.)
        const objects = spaceSlot.objects ?? [];
        objects
            .sort((a, b) => a.order_index - b.order_index)
            .forEach((obj) => {
                if (hideLabels && obj.object_type === 'LABEL') return;
                if (obj.object_type === 'CHAIR_ROW') {
                    createChairRowParts({
                        ...obj,
                        floor_plan_id: 0,
                        created_at: obj.created_at,
                        updated_at: obj.updated_at,
                    }, s).forEach((part) => canvas.add(part));
                    return;
                }
                const fObj = createFabricObject({
                    ...obj,
                    x: obj.x * s,
                    y: obj.y * s,
                    width: obj.width * s,
                    height: obj.height * s,
                    floor_plan_id: 0, // Adapter: SpaceSlotObject → FloorPlanObject shape
                    created_at: obj.created_at,
                    updated_at: obj.updated_at,
                });
                fObj.selectable = false;
                fObj.evented = false;
                canvas.add(fObj);
            });

        const chairObjects = objects.filter((object) => object.object_type === 'CHAIR_ROW');
        const chairSeats = listChairSeats(objects);
        const occupancy = new Map<string, string>();
        const subjects = spaceSlot.subject_positions ?? [];
        const resolvedSubjects = subjects.map((subj) => {
            let sx = subj.x;
            let sy = subj.y;
            let sRot = subj.rotation ?? 0;
            let hidden = false;
            if (momentId) {
                const override = subj.moment_overrides?.find((o) => o.moment_id === momentId);
                if (override?.present === false) hidden = true;
                else if (override) {
                    sx = override.x;
                    sy = override.y;
                    sRot = override.rotation ?? sRot;
                }
            }
            const occupantName = (subj.label?.trim() || subj.day_subject?.name || 'Person').replace(/\n/g, ' ');
            let seatMeta: { side: 'L' | 'R'; rowIndex: number; seatIndex: number } | null = null;
            if (!hidden && chairObjects.length > 0) {
                const snap = findNearestChairSeatMeta(chairObjects, sx, sy);
                if (snap.meta && snap.nearestDistance <= 18) {
                    seatMeta = snap.meta;
                    occupancy.set(chairSeatKey(snap.meta.side, snap.meta.rowIndex, snap.meta.seatIndex), occupantName);
                }
            }
            return { subj, sx, sy, sRot, hidden, seatMeta, occupantName };
        });

        chairSeats.forEach((seat) => {
            const occupant = occupancy.get(chairSeatKey(seat.side, seat.rowIndex, seat.seatIndex));
            const hotspot = createSeatHotspot({
                x: seat.x * s,
                y: seat.y * s,
                radius: Math.max(8, 11 * s),
                side: seat.side,
                rowIndex: seat.rowIndex,
                seatIndex: seat.seatIndex,
                occupantLabel: occupant ?? null,
            });
            canvas.add(hotspot);
        });

        // 2. Subject positions. Slot coordinates are the default blocking.
        // A moment override only moves or hides someone when it exists.
        resolvedSubjects.forEach(({ subj, sx, sy, sRot, hidden, seatMeta, occupantName }) => {
            if (hidden) return;
            const roleNameForTone = (subj.label?.trim() || subj.day_subject?.name || '').trim();
            const normName = roleNameForTone.toLowerCase();
            const isCouple = normName === 'bride' || normName === 'groom';
            const isGuest = /guest|crowd|congregation|audience/i.test(roleNameForTone);
            const sid = subj.day_subject_id ?? subj.id;
            const highlightSet = new Set<number>([
                ...selectedCameraSubjectIds,
                ...highlightSubjectRoleIds,
            ]);
            const missedSet = new Set<number>(missedSubjectIds);
            const isHighlighted = highlightSet.has(sid);
            const isMissed = missedSet.has(sid);
            const rawLabel = (subj.label && subj.label.trim())
                ? subj.label
                : subj.day_subject?.name || undefined;
            const displayLabel = isGuest || (compactSubjectLabels && !isCouple && !isHighlighted && !isMissed)
                ? undefined
                : rawLabel;
            const marker = createSubjectMarker({
                x: sx * s,
                y: sy * s,
                rotation: sRot,
                label: displayLabel,
                subjectId: sid,
                // Three-tone palette matches the shot-preview overlay:
                // bride/groom = rose, wedding party = purple, guests = slate.
                color: isCouple ? '#f472b6' : isGuest ? '#94a3b8' : '#a78bfa',
                isSelected: isHighlighted && !isMissed,
                isMissed,
            });
            marker.data = {
                ...marker.data,
                positionId: subj.id,
                kind: 'subject',
                seatMeta,
                occupantLabel: occupantName,
            };
            marker.selectable = isEditing && !lockSubjects;
            marker.evented = true;
            marker.hasControls = false;
            canvas.add(marker);
        });

        // 3. Camera positions (topmost, merge with moment overrides if active)
        const cameras = showCameras
            ? (spaceSlot.camera_positions ?? [])
                .filter((cam) => cameraTrackCount == null || cameraTrackCount <= 0 || cam.order_index < cameraTrackCount)
            : [];
        cameras.forEach((cam) => {
            let cx = cam.x;
            let cy = cam.y;
            let cRot = cam.rotation;
            let fovAngle = cam.fov_angle;
            if (momentId) {
                const override = cam.moment_overrides?.find((o) => o.moment_id === momentId);
                if (override) {
                    cx = override.x;
                    cy = override.y;
                    cRot = override.rotation ?? cRot;
                    if (override.fov_angle != null) fovAngle = override.fov_angle;
                }
            }

            // Derive label dynamically from track name + equipment (same as viewfinder cards).
            // Camera positions are ordered by order_index → "Camera {index+1}" → equipment lookup.
            let label: string | undefined;
            const cameraNumber = cam.order_index + 1;
            const trackName = `Camera ${cameraNumber}`;
            const equipmentLabel = getEquipmentShortLabelForTrackName(trackName, equipmentAssignmentsBySlot);
            const shortName = `Cam ${cameraNumber}`;
            label = equipmentLabel ? `${shortName} · ${equipmentLabel}` : shortName;

            const framingSubjects = buildFramingSubjectsFromSlot(spaceSlot, momentId);
            const shotBadge = computeCameraShotBadge({
                camera: { x: cx, y: cy, rotation: cRot, fov_angle: fovAngle },
                subjects: framingSubjects,
                subjectIds: cameraSubjectIdsByCamNum[cameraNumber] ?? [],
                currentShotType: shotTypeByCamNum[cameraNumber],
                shotCoupling: shotCouplingByCamNum[cameraNumber],
            });

            const marker = createCameraMarker({
                x: cx * s,
                y: cy * s,
                rotation: cRot,
                trackId: cam.crew_slot_id ?? cam.id,
                label,
                shotBadge,
                color: '#2979FF',
            });

            // FOV cone — apex derived from the marker's actual rendered centre
            // so it stays glued to the camera body regardless of Group bbox.
            if (fovAngle && fovAngle > 0) {
                const isSelectedCam = selectedCameraNumber === cameraNumber;
                const hasConflict = conflictCameraNumbers.includes(cameraNumber);
                const center = marker.getCenterPoint();
                const cone = createFovCone({
                    x: center.x,
                    y: center.y,
                    rotation: cRot,
                    fovAngle,
                    range: (isSelectedCam ? 140 : 100) * s,
                    emphasis: hasConflict
                        ? 'conflict'
                        : isSelectedCam
                            ? 'selected'
                            : 'default',
                });
                canvas.add(cone);
            }
            marker.data = { ...marker.data, positionId: cam.id, cameraNumber };
            marker.selectable = isEditing && !lockCameras;
            // Always evented so camera selection fires onCameraSelect even outside edit mode
            marker.evented = true;
            marker.hasControls = isEditing && !lockCameras;
            if (isEditing && !lockCameras) {
                marker.lockScalingX = true;
                marker.lockScalingY = true;
            }
            canvas.add(marker);
        });

        // 4. Focal distance rings for selected camera
        if (selectedCameraNumber && showCameras) {
            const selectedCam = (spaceSlot.camera_positions ?? []).find(
                (row) => row.order_index + 1 === selectedCameraNumber,
            );
            if (selectedCam) {
                let cx = selectedCam.x;
                let cy = selectedCam.y;
                let cRot = selectedCam.rotation;
                let fovAngle = selectedCam.fov_angle;
                if (momentId) {
                    const override = selectedCam.moment_overrides?.find((o) => o.moment_id === momentId);
                    if (override) {
                        cx = override.x;
                        cy = override.y;
                        cRot = override.rotation ?? cRot;
                        if (override.fov_angle != null) fovAngle = override.fov_angle;
                    }
                }

                const framingSubjects = buildFramingSubjectsFromSlot(spaceSlot, momentId);
                const framing = computeFraming({
                    camera: { x: cx, y: cy, rotation: cRot, fovDegrees: fovAngle ?? 60 },
                    subjects: framingSubjects,
                    subjectIds: cameraSubjectIdsByCamNum[selectedCameraNumber] ?? [],
                    currentShotType: shotTypeByCamNum[selectedCameraNumber],
                    shotCoupling: shotCouplingByCamNum[selectedCameraNumber],
                });
                const focalId = framing.focalSubjectIds[0];
                const focalSubject = framingSubjects.find((subj) => subj.id === focalId);
                if (focalSubject) {
                    const rings = createFocalDistanceRings({
                        x: focalSubject.x * s,
                        y: focalSubject.y * s,
                        radii: focalDistanceRingRadii(fovAngle ?? 60),
                        scale: s,
                    });
                    rings.forEach((ring) => canvas.add(ring));
                }
            }
        }

        canvas.requestRenderAll();
    }, [getCanvas, spaceSlot, isEditing, scale, momentId, lockCameras, lockSubjects, equipmentAssignmentsBySlot, selectedCameraSubjectIds, highlightSubjectRoleIds, cameraTrackCount, showCameras, fillViewport, viewportBackgroundColor, canvasW, canvasH, hideLabels, compactSubjectLabels, cameraSubjectIdsByCamNum, shotTypeByCamNum, shotCouplingByCamNum, selectedCameraNumber, missedSubjectIds, conflictCameraNumbers]);

    useEffect(() => {
        if (isReady) renderAll();
    }, [isReady, renderAll]);

    // Camera selection handler — fires onCameraSelect on mouse:up only when the user
    // clicked (did not drag). Firing on mouse:down caused selection state to update mid-click,
    // which re-triggered renderAll (via selectedCameraSubjectIds dep) → canvas.clear() → the
    // camera object was disposed before Fabric could start its drag transform. Result: stuck camera.
    const onCameraSelectRef = useRef(onCameraSelect);
    onCameraSelectRef.current = onCameraSelect;
    useEffect(() => {
        const canvas = getCanvas();
        if (!canvas) return;
        let pendingCameraNumber: number | null = null;
        let downX = 0;
        let downY = 0;
        const DRAG_THRESHOLD = 4; // px
        const onDown = (e: any) => {
            const target = e.target;
            if (target?.data?.type === 'camera' && target.data.cameraNumber != null) {
                pendingCameraNumber = target.data.cameraNumber;
                downX = e.pointer?.x ?? 0;
                downY = e.pointer?.y ?? 0;
            } else {
                pendingCameraNumber = null;
            }
        };
        const onUp = (e: any) => {
            if (pendingCameraNumber == null) return;
            const upX = e.pointer?.x ?? 0;
            const upY = e.pointer?.y ?? 0;
            const moved = Math.hypot(upX - downX, upY - downY) > DRAG_THRESHOLD;
            const cam = pendingCameraNumber;
            pendingCameraNumber = null;
            if (!moved) {
                onCameraSelectRef.current?.(cam);
            }
        };
        canvas.on('mouse:down', onDown);
        canvas.on('mouse:up', onUp);
        return () => {
            canvas.off('mouse:down', onDown);
            canvas.off('mouse:up', onUp);
        };
    }, [isReady, getCanvas]);

    useEffect(() => {
        const canvas = getCanvas();
        if (!canvas) return;

        const readSeatHover = (target: { data?: Record<string, unknown>; parent?: unknown; group?: unknown } | null | undefined) => {
            let node: { data?: Record<string, unknown>; parent?: unknown; group?: unknown } | null | undefined = target;
            while (node) {
                const data = node.data;
                if (data?.kind === 'seat' || data?.type === 'seat') {
                    const side: 'L' | 'R' = data.side === 'R' ? 'R' : 'L';
                    const meta = { side, rowIndex: Number(data.rowIndex ?? 0), seatIndex: Number(data.seatIndex ?? 0) };
                    return {
                        seatLabel: formatCeremonySeatLabel(meta),
                        occupant: typeof data.occupantLabel === 'string' && data.occupantLabel.trim()
                            ? data.occupantLabel
                            : 'Empty',
                    };
                }
                if (data?.type === 'subject' && data.seatMeta && typeof data.seatMeta === 'object') {
                    const meta = data.seatMeta as { side: 'L' | 'R'; rowIndex: number; seatIndex: number };
                    return {
                        seatLabel: formatCeremonySeatLabel(meta),
                        occupant: typeof data.occupantLabel === 'string' && data.occupantLabel.trim()
                            ? data.occupantLabel
                            : 'Assigned',
                    };
                }
                node = (node.parent ?? node.group) as typeof node;
            }
            return null;
        };

        const onOver = (e: { target?: { set?: (key: string, value: unknown) => void; data?: Record<string, unknown> }; pointer?: { x: number; y: number } }) => {
            const info = readSeatHover(e.target);
            if (e.target?.data?.kind === 'seat' && e.target.set) {
                e.target.set('stroke', 'rgba(122, 64, 88, 0.55)');
                canvas.requestRenderAll();
            }
            if (!info) return;
            setSeatHover({
                left: (e.pointer?.x ?? 0) + 14,
                top: (e.pointer?.y ?? 0) + 12,
                seatLabel: info.seatLabel,
                occupant: info.occupant,
            });
        };
        const onMove = (e: { target?: unknown; pointer?: { x: number; y: number } }) => {
            const info = readSeatHover(e.target as { data?: Record<string, unknown> });
            if (!info) return;
            setSeatHover({
                left: (e.pointer?.x ?? 0) + 14,
                top: (e.pointer?.y ?? 0) + 12,
                seatLabel: info.seatLabel,
                occupant: info.occupant,
            });
        };
        const onOut = (e: { target?: { set?: (key: string, value: unknown) => void; data?: Record<string, unknown> } }) => {
            if (e.target?.data?.kind === 'seat' && e.target.set) {
                e.target.set('stroke', 'transparent');
                canvas.requestRenderAll();
            }
            setSeatHover(null);
        };
        canvas.on('mouse:over', onOver);
        canvas.on('mouse:move', onMove);
        canvas.on('mouse:out', onOut);
        return () => {
            canvas.off('mouse:over', onOver);
            canvas.off('mouse:move', onMove);
            canvas.off('mouse:out', onOut);
        };
    }, [isReady, getCanvas]);

    // Live shot-size badge while dragging a camera (no full canvas rebuild).
    useEffect(() => {
        const canvas = getCanvas();
        if (!canvas || !isEditing || lockCameras) return;
        const onMoving = (e: { target?: Group }) => {
            const target = e.target;
            if (target?.data?.type !== 'camera' || target.data.cameraNumber == null) return;
            updateCameraShotBadge(target, target.data.cameraNumber);
        };
        canvas.on('object:moving', onMoving as (options: unknown) => void);
        return () => {
            canvas.off('object:moving', onMoving);
        };
    }, [isReady, getCanvas, isEditing, lockCameras, updateCameraShotBadge]);

    const onSubjectSelectRef = useRef(onSubjectSelect);
    onSubjectSelectRef.current = onSubjectSelect;
    useEffect(() => {
        const canvas = getCanvas();
        if (!canvas || !onSubjectSelect) return;
        let pendingSubjectId: number | null = null;
        let downX = 0;
        let downY = 0;
        const DRAG_THRESHOLD = 4;
        const onDown = (e: any) => {
            let o: any = e.target;
            while (o) {
                if (o.data?.type === 'subject' && typeof o.data.subjectId === 'number') {
                    pendingSubjectId = o.data.subjectId;
                    downX = e.pointer?.x ?? 0;
                    downY = e.pointer?.y ?? 0;
                    return;
                }
                o = o.parent ?? o.group;
            }
            pendingSubjectId = null;
        };
        const onUp = (e: any) => {
            if (pendingSubjectId == null) return;
            const upX = e.pointer?.x ?? 0;
            const upY = e.pointer?.y ?? 0;
            const moved = Math.hypot(upX - downX, upY - downY) > DRAG_THRESHOLD;
            const sid = pendingSubjectId;
            pendingSubjectId = null;
            if (!moved) {
                onSubjectSelectRef.current?.(sid);
            }
        };
        canvas.on('mouse:down', onDown);
        canvas.on('mouse:up', onUp);
        return () => {
            canvas.off('mouse:down', onDown);
            canvas.off('mouse:up', onUp);
        };
    }, [isReady, getCanvas, onSubjectSelect]);

    if (!spaceSlot) {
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
                <ViewInArRoundedIcon sx={{ fontSize: 28, color: 'rgba(255,255,255,0.18)' }} />
                <Typography sx={{ color: 'rgba(255,255,255,0.35)', fontSize: '0.78rem', textAlign: 'center' }}>
                    No space assigned to this activity
                </Typography>
                <Typography sx={{ color: 'rgba(255,255,255,0.2)', fontSize: '0.68rem', textAlign: 'center' }}>
                    Assign a space slot in the package schedule to see a spatial layout
                </Typography>
            </Box>
        );
    }

    const cameras = spaceSlot.camera_positions ?? [];
    const subjects = spaceSlot.subject_positions ?? [];

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: fillViewport ? 'transparent' : '#F4F1EA', borderRadius: 1.5, border: fillViewport ? 'none' : '1px solid #DDD4C6', overflow: 'hidden' }}>
            {/* Canvas — fills all available height */}
            <Box
                sx={{
                    position: 'relative',
                    flex: 1,
                    minHeight: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                }}
            >
                <canvas ref={canvasRef} />
                {seatHover ? (
                    <Box
                        sx={{
                            position: 'absolute',
                            left: Math.min(seatHover.left, Math.max(8, displayW - 168)),
                            top: Math.min(seatHover.top, Math.max(8, displayH - 56)),
                            pointerEvents: 'none',
                            zIndex: 4,
                            px: 1,
                            py: 0.6,
                            borderRadius: '7px',
                            bgcolor: '#1F1A16',
                            color: '#F6F0E6',
                            boxShadow: '0 8px 20px rgba(31,26,22,0.28)',
                            minWidth: 118,
                        }}
                    >
                        <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#D8C4A8', lineHeight: 1.2 }}>
                            {seatHover.seatLabel}
                        </Typography>
                        <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, mt: 0.2, lineHeight: 1.2 }}>
                            {seatHover.occupant}
                        </Typography>
                    </Box>
                ) : null}
            </Box>

            {!fillViewport && (
                <Typography
                    sx={{
                        fontSize: '0.6rem',
                        color: 'rgba(120,110,100,0.6)',
                        textAlign: 'center',
                        py: 0.25,
                        flexShrink: 0,
                    }}
                >
                    {spaceSlot.label}
                </Typography>
            )}
        </Box>
    );
};
