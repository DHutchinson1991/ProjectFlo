import { countActivityCoverage, normaliseCoverageSlots, presentMomentLink, tracksForCoverageSlots } from '@projectflo/shared';
import { bookedFilmLabel, removePackageMoment, restorePackageMoment } from './moment-lifecycle.service';

describe('moment link and coverage rules', () => {
  it('keeps a missing pointer that was never stored as not linked, and a removed source as needs review', () => {
    expect(presentMomentLink('UNLINKED')).toBe('not-linked');
    expect(presentMomentLink('LINKED')).toBe('linked');
    expect(presentMomentLink('LINKED', true)).toBe('needs-review');
    expect(presentMomentLink('NEEDS_REVIEW')).toBe('needs-review');
  });

  it('uses the booked film name when no couple-facing title was saved', () => {
    expect(bookedFilmLabel({ title: null, film: { name: 'Ceremony Film, PF section walk' } })).toBe('Ceremony Film, PF section walk');
    expect(bookedFilmLabel({ title: '  Highlights for Sam  ', film: { name: 'PF section walk — Highlights' } })).toBe('Highlights for Sam');
    expect(bookedFilmLabel({ title: '   ', film: { name: '' } })).toBe('Wedding film');
  });

  it('counts cameras and microphones from the activity coverage, not a moment override', () => {
    expect(countActivityCoverage(['audio-1', 'audio-2', 'camera-1'])).toEqual({ cameras: 1, audio: 2 });
    expect(countActivityCoverage(['audio-1', 'audio-2'])).toEqual({ cameras: 0, audio: 2 });
    expect(countActivityCoverage(null)).toEqual({ cameras: 0, audio: 0 });
  });

  it('maps several cameras and microphones onto the film tracks', () => {
    const tracks = [
      { id: 1, name: 'Camera 1', type: 'VIDEO' },
      { id: 2, name: 'Camera 2', type: 'VIDEO' },
      { id: 3, name: 'Audio 1', type: 'AUDIO' },
      { id: 4, name: 'Audio 2', type: 'AUDIO' },
    ];
    expect(tracksForCoverageSlots(tracks, normaliseCoverageSlots(['audio-2', 'camera-1', 'camera-2']))).toEqual({
      cameraTrackIds: [1, 2],
      audioTrackIds: [4],
    });
  });

  it('removes a scheduled moment without deleting the film edit or the moment row', async () => {
    const updates: string[] = [];
    const db = {
      packageActivityMoment: {
        findUnique: jest.fn().mockResolvedValue({ id: 7 }),
        update: jest.fn(async () => updates.push('moment')),
        delete: jest.fn(async () => updates.push('deleted')),
      },
      sceneMoment: { updateMany: jest.fn(async () => updates.push('film')) },
      sceneBeat: { updateMany: jest.fn(async () => updates.push('beat')) },
      sceneAudioSource: { updateMany: jest.fn(async () => updates.push('audio')) },
    };

    await removePackageMoment(db as never, 7);

    expect(updates).toEqual(['moment', 'film', 'beat', 'audio']);
    expect(db.packageActivityMoment.delete).not.toHaveBeenCalled();
    expect(db.sceneMoment.updateMany).toHaveBeenCalledWith({
      where: { package_activity_moment_id: 7 },
      data: { link_state: 'NEEDS_REVIEW' },
    });
  });

  it('restores the scheduled moment and clears review on usages that still point at it', async () => {
    const db = {
      packageActivityMoment: {
        findUnique: jest.fn().mockResolvedValue({ id: 7, removed_at: new Date() }),
        update: jest.fn().mockResolvedValue({}),
      },
      sceneMoment: { updateMany: jest.fn().mockResolvedValue({}) },
      sceneBeat: { updateMany: jest.fn().mockResolvedValue({}) },
      sceneAudioSource: { updateMany: jest.fn().mockResolvedValue({}) },
    };

    await restorePackageMoment(db as never, 7);

    expect(db.packageActivityMoment.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { removed_at: null },
    });
    expect(db.sceneMoment.updateMany).toHaveBeenCalledWith({
      where: { package_activity_moment_id: 7, link_state: 'NEEDS_REVIEW' },
      data: { link_state: 'LINKED' },
    });
  });
});
