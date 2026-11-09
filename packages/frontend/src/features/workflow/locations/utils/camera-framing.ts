import {
  computeFraming,
  isGuestLikeSubjectName,
  resolveFocalSubjectIds,
  shotTypeAbbrev,
  subjectsFitInFov,
  type FramingSubject,
} from '@projectflo/shared';
import type { PackageSpaceSlot } from '../types/floor-plan.types';

export function buildFramingSubjectsFromSlot(
  spaceSlot: PackageSpaceSlot,
  packageMomentId: number | null | undefined,
): FramingSubject[] {
  const subjects: FramingSubject[] = [];
  const seen = new Set<number>();

  for (const subj of spaceSlot.subject_positions ?? []) {
    const daySubjectId = subj.day_subject_id;
    if (!daySubjectId || seen.has(daySubjectId)) continue;

    let sx = subj.x;
    let sy = subj.y;
    if (packageMomentId) {
      const override = subj.moment_overrides?.find((o) => o.moment_id === packageMomentId);
      if (override?.present === false) continue;
      if (override) {
        sx = override.x;
        sy = override.y;
      }
    }

    seen.add(daySubjectId);
    const name = (subj.label?.trim() || subj.day_subject?.name || '').trim();
    subjects.push({
      id: daySubjectId,
      x: sx,
      y: sy,
      name,
      isGuestLike: isGuestLikeSubjectName(name) || (subj.day_subject?.count ?? 1) > 10,
    });
  }

  return subjects;
}

export function computeCameraShotBadge(params: {
  camera: { x: number; y: number; rotation: number; fov_angle?: number | null };
  subjects: FramingSubject[];
  subjectIds: number[];
  currentShotType?: string | null;
  shotCoupling?: string | null;
}): string {
  const framing = computeFraming({
    camera: {
      x: params.camera.x,
      y: params.camera.y,
      rotation: params.camera.rotation,
      fovDegrees: params.camera.fov_angle ?? 60,
    },
    subjects: params.subjects,
    subjectIds: params.subjectIds,
    currentShotType: params.currentShotType,
    shotCoupling: params.shotCoupling,
  });
  return shotTypeAbbrev(
    framing.shotCoupling === 'pinned' ? framing.geometricShot : framing.resolvedShot,
  );
}

export interface LiveCoverageIssue {
  cameraNumber: number;
  cameraPositionId: number;
  missedSubjectIds: number[];
  missedNames: string[];
  isMisaligned: boolean;
}

export interface LiveCoverage {
  issues: LiveCoverageIssue[];
  missedSubjectIds: number[];
  misalignedCameraNumbers: number[];
}

function resolveCameraPose(
  cam: NonNullable<PackageSpaceSlot['camera_positions']>[number],
  packageMomentId: number | null | undefined,
) {
  const override = packageMomentId
    ? cam.moment_overrides?.find((o) => o.moment_id === packageMomentId)
    : undefined;
  return {
    x: override?.x ?? cam.x,
    y: override?.y ?? cam.y,
    rotation: override?.rotation ?? cam.rotation,
    fovDegrees: override?.fov_angle ?? cam.fov_angle ?? 60,
  };
}

/** Live FOV coverage from the slot canvas. Independent of scene-prep. */
export function buildLiveCoverageFromSlot(params: {
  spaceSlot: PackageSpaceSlot;
  packageMomentId: number | null | undefined;
  cameraSubjectIdsByCamNum: Record<number, number[]>;
}): LiveCoverage {
  const subjects = buildFramingSubjectsFromSlot(params.spaceSlot, params.packageMomentId);
  const subjectsById = new Map(subjects.map((s) => [s.id, s]));
  const issues: LiveCoverageIssue[] = [];
  const missed = new Set<number>();
  const misaligned: number[] = [];

  for (const cam of params.spaceSlot.camera_positions ?? []) {
    const cameraNumber = cam.order_index + 1;
    const subjectIds = params.cameraSubjectIdsByCamNum[cameraNumber] ?? [];
    if (subjectIds.length === 0) continue;

    const pose = resolveCameraPose(cam, params.packageMomentId);
    const missedIds = subjectIds.filter((id) => {
      const subject = subjectsById.get(id);
      if (!subject) return true;
      return !subjectsFitInFov(pose, [{ x: subject.x, y: subject.y }]);
    });

    const focalIds = resolveFocalSubjectIds(subjectIds, subjectsById);
    const aimIds = focalIds.length > 0 ? focalIds : subjectIds;
    const aimPoints = aimIds
      .map((id) => subjectsById.get(id))
      .filter((s): s is FramingSubject => s != null)
      .map((s) => ({ x: s.x, y: s.y }));
    const isMisaligned =
      !cam.is_unmanned &&
      aimPoints.length > 0 &&
      !subjectsFitInFov(pose, aimPoints);

    if (missedIds.length === 0 && !isMisaligned) continue;

    missedIds.forEach((id) => missed.add(id));
    if (isMisaligned) misaligned.push(cameraNumber);

    issues.push({
      cameraNumber,
      cameraPositionId: cam.id,
      missedSubjectIds: missedIds,
      missedNames: missedIds.map((id) => subjectsById.get(id)?.name || `#${id}`),
      isMisaligned,
    });
  }

  return {
    issues,
    missedSubjectIds: [...missed],
    misalignedCameraNumbers: misaligned,
  };
}

/** True when any manned camera with targets is not aimed at its focal subjects. */
export function slotHasMisalignedCameraAiming(params: {
  spaceSlot: PackageSpaceSlot;
  packageMomentId: number | null | undefined;
  cameraSubjectIdsByCamNum: Record<number, number[]>;
}): boolean {
  return buildLiveCoverageFromSlot(params).misalignedCameraNumbers.length > 0;
}
