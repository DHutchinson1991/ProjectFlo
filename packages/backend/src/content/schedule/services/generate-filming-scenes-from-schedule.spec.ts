import { NotFoundException } from '@nestjs/common';
import { generateFilmingScenesFromSchedule } from './generate-filming-scenes-from-schedule';
import { SchedulePackageService } from './schedule-package.service';

describe('generateFilmingScenesFromSchedule', () => {
  it('creates one scene per uncovered activity and skips a second pass', async () => {
    const scenes: Array<{ id: number; name: string; source_activity_id: number }> = [];
    const schedules: Array<{ package_activity_id: number; scene_id: number }> = [];
    let sceneSeq = 10;

    const prisma = {
      packageFilm: {
        findUnique: jest.fn().mockResolvedValue({
          id: 5,
          package_id: 67,
          film_id: 1,
          package: { id: 67, name: 'Pass 2', contents: { items: [] } },
          film: {
            id: 1,
            name: 'Wedding film',
            brand_id: 1,
            film_type: 'FEATURE',
            montage_preset_id: null,
            target_duration_min: null,
            target_duration_max: null,
          },
        }),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn(),
      },
      packageActivity: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1,
            name: 'Bridal Preparation',
            order_index: 0,
            duration_minutes: 60,
            start_time: '09:00',
            description: null,
            package_event_day: { order_index: 0 },
            moments: [{ id: 11, name: 'Getting ready', description: null, duration_seconds: 120, order_index: 0 }],
          },
          {
            id: 2,
            name: 'Ceremony',
            order_index: 1,
            duration_minutes: 40,
            start_time: '13:00',
            description: null,
            package_event_day: { order_index: 0 },
            moments: [],
          },
        ]),
      },
      packageFilmSceneSchedule: {
        findMany: jest.fn().mockImplementation(async () => schedules.map((row) => ({ ...row }))),
        create: jest.fn().mockImplementation(async ({ data }) => {
          schedules.push({ package_activity_id: data.package_activity_id, scene_id: data.scene_id });
          return data;
        }),
        update: jest.fn(),
      },
      filmScene: {
        findMany: jest.fn().mockImplementation(async () =>
          scenes.map((scene, index) => ({
            id: scene.id,
            name: scene.name,
            source_activity_id: scene.source_activity_id,
            order_index: index,
          })),
        ),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn().mockImplementation(async ({ data }) => {
          const row = { id: sceneSeq++, name: data.name, source_activity_id: data.source_activity_id };
          scenes.push(row);
          return { id: row.id };
        }),
      },
      sceneMoment: {
        create: jest.fn().mockResolvedValue({ id: 81 }),
      },
      filmTimelineTrack: { findMany: jest.fn().mockResolvedValue([]) },
      filmEquipmentAssignment: { findMany: jest.fn().mockResolvedValue([]) },
      momentRecordingSetup: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      cameraSubjectAssignment: { create: jest.fn() },
      projectFilm: {
        update: jest.fn(),
        create: jest.fn(),
      },
    };

    const first = await generateFilmingScenesFromSchedule(prisma as never, 5);
    expect(first.created).toBe(2);
    expect(first.alreadyCovered).toBe(0);
    expect(first.momentsCopied).toBe(1);
    expect(first.forkedFilmId).toBeNull();
    expect(first.scenes.map((scene) => scene.name)).toEqual(['Bridal Preparation', 'Ceremony']);
    expect(prisma.projectFilm.create).not.toHaveBeenCalled();
    expect(prisma.projectFilm.update).not.toHaveBeenCalled();

    const second = await generateFilmingScenesFromSchedule(prisma as never, 5);
    expect(second.created).toBe(0);
    expect(second.alreadyCovered).toBe(2);
    expect(prisma.filmScene.create).toHaveBeenCalledTimes(2);
    expect(prisma.momentRecordingSetup.create).not.toHaveBeenCalled();
  });

  it('assigns only the primary allocated camera to a new moment', async () => {
    const prisma = {
      packageFilm: {
        findUnique: jest.fn().mockResolvedValue({
          id: 5,
          package_id: 67,
          film_id: 1,
          package: { id: 67, name: 'Pass 2', contents: { items: [] } },
          film: { id: 1, name: 'Wedding film', brand_id: 1, film_type: 'FEATURE', montage_preset_id: null, target_duration_min: null, target_duration_max: null },
        }),
        count: jest.fn().mockResolvedValue(0),
      },
      packageActivity: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1,
            name: 'Ceremony',
            order_index: 0,
            duration_minutes: 40,
            start_time: '13:00',
            description: null,
            package_event_day: { order_index: 0 },
            moments: [{ id: 11, name: 'Vows', description: null, duration_seconds: 60, order_index: 0 }],
          },
        ]),
      },
      packageFilmSceneSchedule: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({}),
      },
      filmScene: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 20 }),
      },
      sceneMoment: { create: jest.fn().mockResolvedValue({ id: 81 }) },
      filmTimelineTrack: {
        findMany: jest.fn().mockResolvedValue([
          { id: 4, name: 'Camera 2', type: 'VIDEO', order_index: 1, is_active: true },
          { id: 3, name: 'Camera 1', type: 'VIDEO', order_index: 0, is_active: true },
        ]),
      },
      filmEquipmentAssignment: {
        findMany: jest.fn().mockResolvedValue([
          { notes: 'slot:camera-1' },
          { notes: 'slot:camera-2' },
        ]),
      },
      momentRecordingSetup: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 50 }),
      },
      cameraSubjectAssignment: { create: jest.fn().mockResolvedValue({}) },
    };

    await generateFilmingScenesFromSchedule(prisma as never, 5);

    expect(prisma.cameraSubjectAssignment.create).toHaveBeenCalledTimes(1);
    expect(prisma.cameraSubjectAssignment.create).toHaveBeenCalledWith({
      data: { recording_setup_id: 50, track_id: 3, subject_ids: [], enabled: true },
    });
  });

  it('does not copy a shared film when the package has no schedule', async () => {
    const prisma = {
      packageFilm: {
        findUnique: jest.fn().mockResolvedValue({
          id: 8,
          package_id: 70,
          film_id: 1,
          package: { id: 70, name: 'Empty', contents: { items: [] } },
          film: { id: 1, name: 'Wedding film', brand_id: 1, film_type: 'FEATURE', montage_preset_id: null, target_duration_min: null, target_duration_max: null },
        }),
        count: jest.fn(),
      },
      packageActivity: { findMany: jest.fn().mockResolvedValue([]) },
      packageFilmSceneSchedule: { findMany: jest.fn().mockResolvedValue([]) },
      film: { create: jest.fn() },
    };

    const result = await generateFilmingScenesFromSchedule(prisma as never, 8);

    expect(result.activityCount).toBe(0);
    expect(result.created).toBe(0);
    expect(result.forkedFilmId).toBeNull();
    expect(prisma.packageFilm.count).not.toHaveBeenCalled();
    expect(prisma.film.create).not.toHaveBeenCalled();
  });

  it('reuses an existing scene with the same name instead of adding a second one', async () => {
    const scenes = [{ id: 3, name: 'Ceremony', source_activity_id: null as number | null }];
    const schedules: Array<{ package_activity_id: number; scene_id: number }> = [];
    const prisma = {
      packageFilm: {
        findUnique: jest.fn().mockResolvedValue({
          id: 5,
          package_id: 67,
          film_id: 1,
          package: { id: 67, name: 'Pass 2', contents: { items: [] } },
          film: { id: 1, name: 'Wedding film', brand_id: 1, film_type: 'FEATURE', montage_preset_id: null, target_duration_min: null, target_duration_max: null },
        }),
        count: jest.fn().mockResolvedValue(0),
      },
      packageActivity: {
        findMany: jest.fn().mockResolvedValue([
          { id: 2, name: 'Ceremony', order_index: 0, duration_minutes: 40, start_time: '13:00', description: null, package_event_day: { order_index: 0 }, moments: [] },
          { id: 1, name: 'Bridal Preparation', order_index: 1, duration_minutes: 60, start_time: '09:00', description: null, package_event_day: { order_index: 0 }, moments: [] },
        ]),
      },
      packageFilmSceneSchedule: {
        findMany: jest.fn().mockImplementation(async () => schedules.map((row) => ({ ...row }))),
        create: jest.fn().mockImplementation(async ({ data }) => {
          schedules.push({ package_activity_id: data.package_activity_id, scene_id: data.scene_id });
          return data;
        }),
      },
      filmScene: {
        findMany: jest.fn().mockImplementation(async () => scenes.map((scene, index) => ({ ...scene, order_index: index }))),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn().mockImplementation(async ({ data }) => {
          const row = { id: 44, name: data.name, source_activity_id: data.source_activity_id };
          scenes.push(row);
          return { id: row.id };
        }),
      },
      sceneMoment: { create: jest.fn() },
    };

    const result = await generateFilmingScenesFromSchedule(prisma as never, 5);

    expect(result.created).toBe(1);
    expect(result.scenes.map((scene) => scene.name)).toEqual(['Ceremony', 'Bridal Preparation']);
    expect(prisma.filmScene.create).toHaveBeenCalledTimes(1);
    expect(prisma.filmScene.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: { source_activity_id: 2 },
    });
    expect(schedules.find((row) => row.package_activity_id === 2)?.scene_id).toBe(3);
  });
});

describe('SchedulePackageService.generateScenesFromSchedule', () => {
  it('hides a package film that belongs to another studio', async () => {
    const prisma = {
      packageFilm: {
        findFirst: jest.fn().mockResolvedValue({ id: 331, package: { brand_id: 1 } }),
      },
    };
    const service = new SchedulePackageService(prisma as never, {} as never, {} as never);
    await expect(service.generateScenesFromSchedule(397, 331, 99)).rejects.toThrow(NotFoundException);
  });

  it('reports a missing package film', async () => {
    const prisma = {
      packageFilm: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = new SchedulePackageService(prisma as never, {} as never, {} as never);
    await expect(service.generateScenesFromSchedule(397, 99999, 1)).rejects.toThrow(NotFoundException);
  });
});
