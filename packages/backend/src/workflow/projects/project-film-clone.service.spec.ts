import { ProjectFilmCloneService } from './project-film-clone.service';

describe('ProjectFilmCloneService', () => {
  it('skips deep clone when instance scenes already exist', async () => {
    const prisma = {
      projectFilmScene: {
        count: jest.fn().mockResolvedValue(3),
      },
      filmTimelineTrack: {
        findMany: jest.fn(),
      },
    };
    const service = new ProjectFilmCloneService(prisma as never);

    const result = await service.cloneFilmContent(
      { projectId: 133, projectFilmId: 9 },
      10,
      prisma as never,
    );

    expect(prisma.filmTimelineTrack.findMany).not.toHaveBeenCalled();
    expect(result.summary).toMatchObject({
      project_film_id: 9,
      scenes_created: 3,
      skipped: true,
    });
  });
});
