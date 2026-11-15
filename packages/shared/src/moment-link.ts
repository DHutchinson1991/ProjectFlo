export type MomentLinkState = 'LINKED' | 'UNLINKED' | 'NEEDS_REVIEW';
export type LinkPresentation = 'linked' | 'not-linked' | 'needs-review';

const SLOT_KEY = /^(camera|audio)-(\d+)$/;

export function presentMomentLink(
  state: MomentLinkState | null | undefined,
  sourceRemoved = false,
): LinkPresentation {
  if (sourceRemoved || state === 'NEEDS_REVIEW') return 'needs-review';
  if (state === 'LINKED') return 'linked';
  return 'not-linked';
}

export function linkPresentationLabel(presentation: LinkPresentation): string {
  if (presentation === 'linked') return 'Linked';
  if (presentation === 'needs-review') return 'Needs review';
  return 'Not linked';
}

export function slotKeyForTrack(name: string, type: string): string | null {
  const camera = /^Camera\s+(\d+)$/i.exec(name.trim());
  if (camera && type === 'VIDEO') return `camera-${Number(camera[1])}`;
  const audio = /^Audio\s+(\d+)$/i.exec(name.trim());
  if (audio && type === 'AUDIO') return `audio-${Number(audio[1])}`;
  return null;
}

export function normaliseCoverageSlots(slots: string[]): string[] {
  const unique = new Set<string>();
  for (const slot of slots) {
    const match = SLOT_KEY.exec(slot.trim().toLowerCase());
    if (!match) {
      throw new Error(`Unknown coverage slot: ${slot}`);
    }
    unique.add(`${match[1]}-${Number(match[2])}`);
  }
  return [...unique].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
}

export function tracksForCoverageSlots<T extends { id: number; name: string; type: string }>(
  tracks: T[],
  slots: string[],
): { cameraTrackIds: number[]; audioTrackIds: number[] } {
  const wanted = new Set(slots);
  const cameraTrackIds: number[] = [];
  const audioTrackIds: number[] = [];
  for (const track of tracks) {
    const key = slotKeyForTrack(track.name, track.type);
    if (!key || !wanted.has(key)) continue;
    if (key.startsWith('camera-')) cameraTrackIds.push(track.id);
    if (key.startsWith('audio-')) audioTrackIds.push(track.id);
  }
  return { cameraTrackIds, audioTrackIds };
}
