export type CoverageTrack = {
  id: number;
  name?: string | null;
  type?: string | null;
  track_type?: string | null;
  order_index?: number;
  is_active?: boolean;
};

const CAMERA_TRACK_NAME = /^Camera\s+(\d+)$/i;
const CAMERA_SLOT_NOTE = /^slot:camera-(\d+)$/i;
const CAMERA_SLOT_KEY = /^camera-(\d+)$/i;

export function cameraSlotIndex(trackName?: string | null): number | null {
  const match = trackName?.trim().match(CAMERA_TRACK_NAME);
  if (!match) return null;
  const index = Number(match[1]);
  return Number.isInteger(index) && index > 0 ? index : null;
}

export function allocatedCameraSlotsFromNotes(notes: Array<string | null | undefined>): number[] {
  const slots = new Set<number>();
  for (const note of notes) {
    const match = note?.trim().match(CAMERA_SLOT_NOTE);
    if (!match) continue;
    const index = Number(match[1]);
    if (Number.isInteger(index) && index > 0) slots.add(index);
  }
  return [...slots];
}

export function allocatedCameraSlotsFromKeys(slotKeys: string[]): number[] {
  const slots = new Set<number>();
  for (const key of slotKeys) {
    const match = key.trim().match(CAMERA_SLOT_KEY);
    if (!match) continue;
    const index = Number(match[1]);
    if (Number.isInteger(index) && index > 0) slots.add(index);
  }
  return [...slots];
}

/** The first active camera track whose slot has real equipment on the job. */
export function primaryAllocatedCameraTrack<T extends CoverageTrack>(
  tracks: T[],
  allocatedCameraSlots: number[],
): T | null {
  const slots = new Set(allocatedCameraSlots.filter((slot) => Number.isInteger(slot) && slot > 0));
  if (slots.size === 0) return null;

  const candidates = tracks.filter((track) => {
    const type = (track.type || track.track_type || '').toUpperCase();
    if (type !== 'VIDEO') return false;
    if (track.is_active === false) return false;
    const slot = cameraSlotIndex(track.name);
    return slot != null && slots.has(slot);
  });

  candidates.sort((left, right) => {
    const slotDiff = (cameraSlotIndex(left.name) ?? 999) - (cameraSlotIndex(right.name) ?? 999);
    if (slotDiff !== 0) return slotDiff;
    return (left.order_index ?? 0) - (right.order_index ?? 0);
  });

  return candidates[0] ?? null;
}

export function allocatedCameraTrackIds<T extends CoverageTrack>(
  tracks: T[],
  allocatedCameraSlots: number[],
): number[] {
  const slots = new Set(allocatedCameraSlots);
  return tracks
    .filter((track) => {
      const type = (track.type || track.track_type || '').toUpperCase();
      if (type !== 'VIDEO' || track.is_active === false) return false;
      const slot = cameraSlotIndex(track.name);
      return slot != null && slots.has(slot);
    })
    .map((track) => track.id);
}

/** Activity-row counts. Only this activity's saved coverage slots count, not day kit or a moment's custom cameras. */
export function countActivityCoverage(slots: readonly string[] | null | undefined): { cameras: number; audio: number } {
  const list = Array.isArray(slots) ? slots : [];
  return {
    cameras: list.filter((slot) => /^camera-\d+$/i.test(String(slot))).length,
    audio: list.filter((slot) => /^audio-\d+$/i.test(String(slot))).length,
  };
}

/** Warn only when no camera exists on the job, or a saved camera is not one of those cameras. */
export function cameraCoverageWarning(input: {
  allocatedTrackIds: number[];
  assignedTrackIds: number[];
}): 'no-camera' | 'camera-not-on-job' | null {
  if (input.allocatedTrackIds.length === 0) return 'no-camera';
  const allowed = new Set(input.allocatedTrackIds);
  if (input.assignedTrackIds.some((id) => !allowed.has(id))) return 'camera-not-on-job';
  return null;
}
