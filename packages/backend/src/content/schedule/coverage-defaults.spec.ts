import { coverageKeysFromCategories, defaultCoverageSlots, safeCrewAssignments } from './coverage-defaults';

describe('defaultCoverageSlots', () => {
  const filmed = { cameras: ['camera-1'], microphones: ['audio-1'], usedCameras: [], usedMicrophones: [], timed: true, filmed: true };

  it('assigns the only free camera and microphone', () => {
    expect(defaultCoverageSlots(filmed)).toEqual(['camera-1', 'audio-1']);
  });

  it('does not assign a camera that an overlapping activity already uses', () => {
    expect(defaultCoverageSlots({ ...filmed, usedCameras: ['camera-1'] })).toEqual(['require-camera', 'audio-1']);
  });

  it('does not pick between two cameras', () => {
    expect(defaultCoverageSlots({ ...filmed, cameras: ['camera-1', 'camera-2'] })).toEqual(['require-camera', 'audio-1']);
  });

  it('leaves an untimed activity unresolved', () => {
    expect(defaultCoverageSlots({ ...filmed, timed: false })).toEqual(['require-camera', 'require-audio']);
  });

  it('leaves an activity with no template moments unspecified', () => {
    expect(defaultCoverageSlots({ ...filmed, filmed: false })).toEqual([]);
  });
});

describe('safeCrewAssignments', () => {
  const slots = [
    { id: 1, role: 'videographer' },
    { id: 2, role: 'editor' },
  ];

  it('assigns the only free videographer to a filmed activity', () => {
    expect(safeCrewAssignments({ filmed: true, timed: true, slots, usedSlotIds: [] })).toEqual([1]);
  });

  it('leaves the videographer available when the slot is already on an overlapping activity', () => {
    expect(safeCrewAssignments({ filmed: true, timed: true, slots, usedSlotIds: [1] })).toEqual([]);
  });

  it('does not choose between two videographers', () => {
    expect(safeCrewAssignments({
      filmed: true,
      timed: true,
      slots: [...slots, { id: 3, role: 'videographer' }],
      usedSlotIds: [],
    })).toEqual([]);
  });

  it('does not assign an editor, or anyone, to an activity with no template moments', () => {
    expect(safeCrewAssignments({ filmed: false, timed: true, slots, usedSlotIds: [] })).toEqual([]);
  });
});

describe('coverageKeysFromCategories', () => {
  it('numbers cameras and microphones and ignores other kit', () => {
    expect(coverageKeysFromCategories(['LENS', 'CAMERA', 'AUDIO', 'CAMERA'])).toEqual({
      cameras: ['camera-1', 'camera-2'],
      microphones: ['audio-1'],
    });
  });
});
