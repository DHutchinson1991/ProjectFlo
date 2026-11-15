import {
  allocatedCameraSlotsFromNotes,
  primaryAllocatedCameraTrack,
} from '@projectflo/shared';

type TrackRow = {
  id: number;
  name: string;
  type: string;
  order_index: number;
  is_active: boolean;
};

type AssignmentDb = {
  filmTimelineTrack: {
    findMany(args: {
      where: { film_id: number; type: 'VIDEO'; is_active: boolean };
      select: { id: true; name: true; type: true; order_index: true; is_active: true };
    }): Promise<TrackRow[]>;
  };
  filmEquipmentAssignment: {
    findMany(args: {
      where: { film_id: number };
      select: { notes: true };
    }): Promise<Array<{ notes: string | null }>>;
  };
  momentRecordingSetup: {
    findUnique(args: { where: { moment_id: number }; select: { id: true } }): Promise<{ id: number } | null>;
    create(args: {
      data: { moment_id: number; audio_track_ids: number[]; graphics_enabled: boolean; coverage_origin?: 'SAVED' | 'INHERITED' };
      select: { id: true };
    }): Promise<{ id: number }>;
  };
  cameraSubjectAssignment: {
    create(args: {
      data: { recording_setup_id: number; track_id: number; subject_ids: number[]; enabled: boolean };
    }): Promise<unknown>;
  };
};

/**
 * Gives a new package-film moment the job's primary camera.
 * Does nothing when the moment already has a setup, or when no allocated camera exists.
 */
export async function assignPrimaryCameraToNewLibraryMoment(
  db: AssignmentDb,
  filmId: number,
  momentId: number,
): Promise<number | null> {
  const existing = await db.momentRecordingSetup.findUnique({
    where: { moment_id: momentId },
    select: { id: true },
  });
  if (existing) return null;

  const [tracks, assignments] = await Promise.all([
    db.filmTimelineTrack.findMany({
      where: { film_id: filmId, type: 'VIDEO', is_active: true },
      select: { id: true, name: true, type: true, order_index: true, is_active: true },
    }),
    db.filmEquipmentAssignment.findMany({
      where: { film_id: filmId },
      select: { notes: true },
    }),
  ]);

  const primary = primaryAllocatedCameraTrack(
    tracks,
    allocatedCameraSlotsFromNotes(assignments.map((row) => row.notes)),
  );
  if (!primary) return null;

  const setup = await db.momentRecordingSetup.create({
    data: { moment_id: momentId, audio_track_ids: [], graphics_enabled: false, coverage_origin: 'INHERITED' },
    select: { id: true },
  });
  await db.cameraSubjectAssignment.create({
    data: {
      recording_setup_id: setup.id,
      track_id: primary.id,
      subject_ids: [],
      enabled: true,
    },
  });
  return primary.id;
}

type ProjectAssignmentDb = {
  projectFilmTimelineTrack: {
    findMany(args: {
      where: { project_film_id: number; type: 'VIDEO'; is_active: boolean };
      select: { id: true; name: true; type: true; order_index: true; is_active: true };
    }): Promise<TrackRow[]>;
  };
  projectFilmEquipmentAssignment: {
    findMany(args: {
      where: { project_film_id: number };
      select: { notes: true };
    }): Promise<Array<{ notes: string | null }>>;
  };
  projectMomentRecordingSetup: {
    findUnique(args: { where: { project_moment_id: number }; select: { id: true } }): Promise<{ id: number } | null>;
    create(args: {
      data: {
        project_moment_id: number;
        audio_track_ids: number[];
        graphics_enabled: boolean;
        coverage_origin?: 'SAVED' | 'INHERITED';
      };
      select: { id: true };
    }): Promise<{ id: number }>;
  };
  projectCameraSubjectAssignment: {
    create(args: {
      data: { recording_setup_id: number; track_id: number; subject_ids: number[] };
    }): Promise<unknown>;
  };
};

export async function assignPrimaryCameraToNewProjectMoment(
  db: ProjectAssignmentDb,
  input: { projectFilmId: number; momentId: number },
): Promise<number | null> {
  const existing = await db.projectMomentRecordingSetup.findUnique({
    where: { project_moment_id: input.momentId },
    select: { id: true },
  });
  if (existing) return null;

  const [tracks, assignments] = await Promise.all([
    db.projectFilmTimelineTrack.findMany({
      where: { project_film_id: input.projectFilmId, type: 'VIDEO', is_active: true },
      select: { id: true, name: true, type: true, order_index: true, is_active: true },
    }),
    db.projectFilmEquipmentAssignment.findMany({
      where: { project_film_id: input.projectFilmId },
      select: { notes: true },
    }),
  ]);

  const primary = primaryAllocatedCameraTrack(
    tracks,
    allocatedCameraSlotsFromNotes(assignments.map((row) => row.notes)),
  );
  if (!primary) return null;

  const setup = await db.projectMomentRecordingSetup.create({
    data: {
      project_moment_id: input.momentId,
      audio_track_ids: [],
      graphics_enabled: false,
      coverage_origin: 'INHERITED',
    },
    select: { id: true },
  });
  await db.projectCameraSubjectAssignment.create({
    data: {
      recording_setup_id: setup.id,
      track_id: primary.id,
      subject_ids: [],
    },
  });
  return primary.id;
}
