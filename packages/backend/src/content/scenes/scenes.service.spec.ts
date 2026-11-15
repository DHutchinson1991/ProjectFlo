import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SceneType } from '@prisma/client';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { CreateSceneDto } from './dto/create-scene.dto';
import { ScenesCrudService } from './services/scenes-crud.service';

const mockPrisma = {
  film: {
    findUnique: jest.fn(),
  },
  sceneTemplate: {
    findUnique: jest.fn(),
  },
  filmScene: {
    count: jest.fn(),
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

describe('ScenesCrudService', () => {
  let service: ScenesCrudService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScenesCrudService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<ScenesCrudService>(ScenesCrudService);
    jest.clearAllMocks();
  });

  it('creates a scene with valid data', async () => {
    const now = new Date('2026-04-20T00:00:00.000Z');
    const dto: CreateSceneDto = {
      film_id: 7,
      name: 'UnitTest Scene',
    };

    mockPrisma.film.findUnique.mockResolvedValue({ id: 7, name: 'Demo Film' });
    mockPrisma.filmScene.count.mockResolvedValue(0);
    mockPrisma.filmScene.create.mockResolvedValue({
      id: 1,
      film_id: 7,
      name: 'UnitTest Scene',
      mode: SceneType.MOMENTS,
      scene_template_id: null,
      shot_count: null,
      duration_seconds: null,
      montage_style: null,
      montage_bpm: null,
      order_index: 0,
      created_at: now,
      updated_at: now,
    });

    const result = await service.create(dto);

    expect(result).toEqual(
      expect.objectContaining({
        id: 1,
        film_id: 7,
        name: 'UnitTest Scene',
        mode: SceneType.MOMENTS,
      }),
    );
    expect(mockPrisma.filmScene.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        film_id: 7,
        name: 'UnitTest Scene',
        mode: SceneType.MOMENTS,
        order_index: 0,
      }),
    });
  });

  it('throws when the film does not exist', async () => {
    const dto: CreateSceneDto = {
      film_id: 999,
      name: 'Missing Film Scene',
    };

    mockPrisma.film.findUnique.mockResolvedValue(null);

    await expect(service.create(dto)).rejects.toThrow(NotFoundException);
  });

  it('preserves shot_count and duration_seconds on partial rename', async () => {
    const now = new Date('2026-04-20T00:00:00.000Z');
    mockPrisma.filmScene.findUnique.mockResolvedValue({
      id: 12,
      film_id: 7,
      name: 'Old name',
      shot_count: 8,
      duration_seconds: 90,
    });
    mockPrisma.filmScene.update.mockResolvedValue({
      id: 12,
      film_id: 7,
      name: 'New name',
      mode: SceneType.MOMENTS,
      scene_template_id: null,
      shot_count: 8,
      duration_seconds: 90,
      montage_style: null,
      montage_bpm: null,
      order_index: 0,
      created_at: now,
      updated_at: now,
    });

    await service.update(12, { name: 'New name' });

    expect(mockPrisma.filmScene.update).toHaveBeenCalledWith({
      where: { id: 12 },
      data: expect.not.objectContaining({
        shot_count: null,
        duration_seconds: null,
      }),
    });
    const data = mockPrisma.filmScene.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('shot_count');
    expect(data).not.toHaveProperty('duration_seconds');
    expect(data.name).toBe('New name');
  });
});
