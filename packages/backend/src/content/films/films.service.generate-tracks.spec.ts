import { FilmsService } from './films.service';

describe('FilmsService.generateTracks', () => {
  function buildService(overrides?: {
    existingTracks?: Array<{ id: number; name: string; type: string; order_index: number }>;
    equipmentSummary?: { cameras: number; audio: number };
    equipmentCounts?: { cameras: number; audio: number };
  }) {
    const existingTracks = overrides?.existingTracks ?? [];
    const configureEquipment = jest.fn().mockResolvedValue(undefined);
    const prisma = {
      filmTimelineTrack: {
        count: jest.fn().mockResolvedValue(existingTracks.length),
        findMany: jest.fn().mockResolvedValue(existingTracks),
      },
    };
    const equipmentService = {
      configureEquipment,
      getEquipmentSummary: jest
        .fn()
        .mockResolvedValue(overrides?.equipmentSummary ?? { cameras: 0, audio: 0 }),
      getEquipmentCounts: jest
        .fn()
        .mockResolvedValue(overrides?.equipmentCounts ?? { cameras: 2, audio: 1 }),
    };
    const service = new FilmsService(prisma as never, equipmentService as never);
    jest.spyOn(service, 'findOne').mockResolvedValue({ id: 10 } as never);
    return { service, prisma, configureEquipment, equipmentService };
  }

  it('returns existing tracks without wiping when overwrite is false', async () => {
    const existing = [
      { id: 1, name: 'Camera 1', type: 'VIDEO', order_index: 1 },
      { id: 2, name: 'Audio 1', type: 'AUDIO', order_index: 2 },
    ];
    const { service, configureEquipment } = buildService({ existingTracks: existing });

    const result = await service.generateTracks(10, { overwrite: false });

    expect(configureEquipment).not.toHaveBeenCalled();
    expect(result).toEqual(existing);
  });

  it('seeds default camera/audio tracks when none exist', async () => {
    const { service, configureEquipment, equipmentService } = buildService({
      existingTracks: [],
      equipmentSummary: { cameras: 0, audio: 0 },
    });

    await service.generateTracks(10, { overwrite: false });

    expect(equipmentService.getEquipmentSummary).toHaveBeenCalledWith(10);
    expect(configureEquipment).toHaveBeenCalledWith(10, 1, 1);
  });

  it('on overwrite uses current track counts, not empty equipment assignments', async () => {
    const existing = [{ id: 1, name: 'Camera 1', type: 'VIDEO', order_index: 1 }];
    const { service, configureEquipment, equipmentService } = buildService({
      existingTracks: existing,
      equipmentSummary: { cameras: 0, audio: 0 },
      equipmentCounts: { cameras: 3, audio: 2 },
    });

    await service.generateTracks(10, { overwrite: true });

    expect(equipmentService.getEquipmentCounts).toHaveBeenCalledWith(10);
    expect(configureEquipment).toHaveBeenCalledWith(10, 3, 2);
  });
});
