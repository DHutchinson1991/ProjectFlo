import {
  allocatedCameraSlotsFromNotes,
  cameraCoverageWarning,
  primaryAllocatedCameraTrack,
} from '@projectflo/shared';
import {
  assignPrimaryCameraToNewLibraryMoment,
  assignPrimaryCameraToNewProjectMoment,
} from './assign-primary-camera';

const tracks = [
  { id: 9, name: 'Camera 2', type: 'VIDEO', order_index: 1, is_active: true },
  { id: 4, name: 'Camera 1', type: 'VIDEO', order_index: 0, is_active: true },
  { id: 5, name: 'Camera 3', type: 'VIDEO', order_index: 2, is_active: false },
];

describe('primary camera coverage', () => {
  it('uses the first allocated camera and ignores an inactive or unallocated camera', () => {
    const slots = allocatedCameraSlotsFromNotes(['slot:camera-2', 'slot:camera-1', 'not a camera']);
    expect(primaryAllocatedCameraTrack(tracks, slots)?.id).toBe(4);
    expect(primaryAllocatedCameraTrack(tracks, [2])?.id).toBe(9);
    expect(primaryAllocatedCameraTrack(tracks, [])).toBeNull();
    expect(primaryAllocatedCameraTrack([{ id: 1, name: 'Camera 1', type: 'VIDEO', order_index: 0, is_active: true }], [])).toBeNull();
  });

  it('warns only when no camera is on the job or a saved camera is not allocated', () => {
    expect(cameraCoverageWarning({ allocatedTrackIds: [], assignedTrackIds: [] })).toBe('no-camera');
    expect(cameraCoverageWarning({ allocatedTrackIds: [4], assignedTrackIds: [4] })).toBeNull();
    expect(cameraCoverageWarning({ allocatedTrackIds: [4], assignedTrackIds: [] })).toBeNull();
    expect(cameraCoverageWarning({ allocatedTrackIds: [4], assignedTrackIds: [9] })).toBe('camera-not-on-job');
  });

  it('does not replace a moment that already has a camera choice', async () => {
    const db = {
      momentRecordingSetup: { findUnique: jest.fn().mockResolvedValue({ id: 1 }), create: jest.fn() },
      filmTimelineTrack: { findMany: jest.fn() },
      filmEquipmentAssignment: { findMany: jest.fn() },
      cameraSubjectAssignment: { create: jest.fn() },
    };

    await expect(assignPrimaryCameraToNewLibraryMoment(db, 1, 8)).resolves.toBeNull();
    expect(db.momentRecordingSetup.create).not.toHaveBeenCalled();
  });

  it('assigns the primary camera on a booked film and leaves shot planning empty', async () => {
    const db = {
      projectMomentRecordingSetup: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 70 }),
      },
      projectFilmTimelineTrack: {
        findMany: jest.fn().mockResolvedValue(tracks),
      },
      projectFilmEquipmentAssignment: {
        findMany: jest.fn().mockResolvedValue([{ notes: 'slot:camera-1' }, { notes: 'slot:camera-2' }]),
      },
      projectCameraSubjectAssignment: { create: jest.fn().mockResolvedValue({}) },
    };

    await expect(assignPrimaryCameraToNewProjectMoment(db, { projectFilmId: 3, momentId: 12 })).resolves.toBe(4);
    expect(db.projectCameraSubjectAssignment.create).toHaveBeenCalledWith({
      data: { recording_setup_id: 70, track_id: 4, subject_ids: [] },
    });
  });
});
