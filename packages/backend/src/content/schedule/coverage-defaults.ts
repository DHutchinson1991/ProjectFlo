export type CoverageChoice = {
  cameras: string[];
  microphones: string[];
  /** Keys already used by an activity that overlaps this one. */
  usedCameras: string[];
  usedMicrophones: string[];
  /** Untimed work is not given a camera, because its time may overlap later. */
  timed: boolean;
  /** The activity template includes moments, so the activity is expected to be filmed. */
  filmed: boolean;
};

/**
 * A requirement is not an assignment.
 * One free camera or microphone may be assigned. Anything else stays unresolved.
 */
export function defaultCoverageSlots(input: CoverageChoice): string[] {
  if (!input.filmed) return [];
  const slots: string[] = [];
  const freeCamera = input.timed
    ? input.cameras.find((key) => !input.usedCameras.includes(key))
    : undefined;
  if (input.cameras.length === 1 && freeCamera) slots.push(freeCamera);
  else slots.push('require-camera');
  const freeMicrophone = input.timed
    ? input.microphones.find((key) => !input.usedMicrophones.includes(key))
    : undefined;
  if (input.microphones.length === 1 && freeMicrophone) slots.push(freeMicrophone);
  else slots.push('require-audio');
  return slots;
}

export function dayEquipmentKeys(contents: unknown, dayId: number): { cameras: string[]; microphones: string[] } {
  if (!contents || typeof contents !== 'object') return { cameras: [], microphones: [] };
  const map = (contents as { day_equipment?: Record<string, unknown> }).day_equipment;
  const rows = map?.[String(dayId)];
  if (!Array.isArray(rows)) return { cameras: [], microphones: [] };
  const cameras: string[] = [];
  const microphones: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const slot = String((row as { slot_type?: string }).slot_type ?? '');
    const track = Number((row as { track_number?: number }).track_number ?? 0);
    if (!Number.isFinite(track) || track <= 0) continue;
    if (slot === 'CAMERA') cameras.push(`camera-${track}`);
    if (slot === 'AUDIO') microphones.push(`audio-${track}`);
  }
  return { cameras, microphones };
}

export function clockMinutes(value?: string | null): number | null {
  if (!value) return null;
  const match = /(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function timesOverlap(
  leftStart: string | null | undefined,
  leftDuration: number | null | undefined,
  rightStart: string | null | undefined,
  rightDuration: number | null | undefined,
): boolean {
  const left = clockMinutes(leftStart);
  const right = clockMinutes(rightStart);
  if (left == null || right == null || !leftDuration || !rightDuration) return false;
  return left < right + rightDuration && right < left + leftDuration;
}

const ACTIVITY_CREW_ROLES = ['videographer', 'sound_engineer'];

/**
 * A filmed, timed activity may take the single free on-site slot for a required role.
 * Two slots, an overlap, or an untimed activity leave the requirement unresolved.
 */
export function safeCrewAssignments(input: {
  filmed: boolean;
  timed: boolean;
  slots: Array<{ id: number; role: string }>;
  usedSlotIds: number[];
  requiredRoles?: string[];
}): number[] {
  if (!input.filmed || !input.timed) return [];
  const chosen: number[] = [];
  for (const role of input.requiredRoles ?? ACTIVITY_CREW_ROLES) {
    const matching = input.slots.filter((slot) => slot.role === role);
    const free = matching.filter((slot) => !input.usedSlotIds.includes(slot.id));
    if (matching.length === 1 && free.length === 1) chosen.push(free[0].id);
  }
  return chosen;
}

export function coverageKeysFromCategories(categories: string[]): { cameras: string[]; microphones: string[] } {
  let cameras = 0;
  let microphones = 0;
  const cameraKeys: string[] = [];
  const microphoneKeys: string[] = [];
  for (const category of categories) {
    if (category === 'CAMERA') cameraKeys.push(`camera-${++cameras}`);
    if (category === 'AUDIO') microphoneKeys.push(`audio-${++microphones}`);
  }
  return { cameras: cameraKeys, microphones: microphoneKeys };
}
