/**
 * Isolated PF-24/25 clone + library isolation walk (no project 133 mutation).
 * Creates disposable package + project, ensures PackageFilm, clones ProjectFilm
 * content twice (idempotent), mutates instance scene name, asserts library Film
 * scene unchanged, then cleans up.
 */
import { PrismaClient } from '@prisma/client';
import { ensurePackageFilmsFromContents } from '../src/catalog/packages/services/ensure-package-films';
import { ProjectFilmCloneService } from '../src/workflow/projects/project-film-clone.service';

async function main() {
  const prisma = new PrismaClient();
  const created = {
    packageIds: [] as number[],
    projectIds: [] as number[],
    projectFilmIds: [] as number[],
  };

  try {
    const brand = await prisma.brands.findFirst({
      where: { name: { contains: 'Moonrise', mode: 'insensitive' } },
      select: { id: true },
    });
    if (!brand) throw new Error('Moonrise brand not found');

    const film = await prisma.film.findFirst({
      where: { brand_id: brand.id },
      select: {
        id: true,
        name: true,
        scenes: { select: { id: true, name: true }, orderBy: { order_index: 'asc' }, take: 5 },
        _count: { select: { scenes: true, tracks: true } },
      },
      orderBy: { id: 'asc' },
    });
    if (!film) throw new Error('No library film');

    const librarySceneSnapshot = film.scenes.map((s) => ({ id: s.id, name: s.name }));

    const client = await prisma.clients.findFirst({
      where: { brand_id: brand.id },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    if (!client) throw new Error('No Moonrise client found for disposable project');

    const pkg = await prisma.service_packages.create({
      data: {
        brand_id: brand.id,
        name: `PF-24/25 clone fixture ${Date.now()}`,
        is_active: false,
        contents: {
          items: [
            {
              id: 'fixture-film',
              type: 'film',
              referenceId: film.id,
              description: film.name,
              config: { linked_film_id: film.id },
            },
          ],
        },
      },
    });
    created.packageIds.push(pkg.id);

    const ensure = await ensurePackageFilmsFromContents(prisma, pkg.id, { strict: true });
    const packageFilm = await prisma.packageFilm.findFirst({
      where: { package_id: pkg.id, film_id: film.id },
      select: { id: true },
    });
    if (!packageFilm) throw new Error('PackageFilm missing after ensure');

    const project = await prisma.projects.create({
      data: {
        brand_id: brand.id,
        client_id: client.id,
        project_name: `PF-24/25 clone project ${Date.now()}`,
        source_package_id: pkg.id,
        wedding_date: new Date('2099-06-15T12:00:00.000Z'),
      },
      select: { id: true },
    });
    created.projectIds.push(project.id);

    const projectFilm = await prisma.projectFilm.create({
      data: {
        project_id: project.id,
        film_id: film.id,
        package_film_id: packageFilm.id,
        order_index: 0,
      },
      select: { id: true },
    });
    created.projectFilmIds.push(projectFilm.id);

    const cloneService = new ProjectFilmCloneService(prisma as never);
    const first = await cloneService.cloneFilmContent(
      { projectId: project.id, projectFilmId: projectFilm.id },
      film.id,
      prisma as never,
    );
    const second = await cloneService.cloneFilmContent(
      { projectId: project.id, projectFilmId: projectFilm.id },
      film.id,
      prisma as never,
    );

    const instanceScenes = await prisma.projectFilmScene.findMany({
      where: { project_film_id: projectFilm.id },
      select: { id: true, name: true, source_scene_id: true },
      orderBy: { order_index: 'asc' },
    });
    const instanceTracks = await prisma.projectFilmTimelineTrack.count({
      where: { project_film_id: projectFilm.id },
    });

    if (instanceScenes.length === 0) {
      throw new Error('Expected at least one instance scene after clone');
    }
    if (second.summary.skipped !== true) {
      throw new Error('Second clone should skip when scenes exist');
    }
    if (instanceScenes.length !== first.summary.scenes_created) {
      throw new Error('Scene count mismatch after first clone');
    }

    const mutatedName = `PF-24 instance edit ${Date.now()}`;
    await prisma.projectFilmScene.update({
      where: { id: instanceScenes[0].id },
      data: { name: mutatedName },
    });

    const libraryAfter = await prisma.filmScene.findMany({
      where: { film_id: film.id },
      select: { id: true, name: true },
      orderBy: { order_index: 'asc' },
      take: 5,
    });

    if (JSON.stringify(libraryAfter) !== JSON.stringify(librarySceneSnapshot)) {
      throw new Error('Library film scenes changed after instance edit');
    }

    const sceneCountAfter = await prisma.filmScene.count({ where: { film_id: film.id } });
    if (sceneCountAfter !== film._count.scenes) {
      throw new Error('Library scene count changed');
    }

    // Idempotent ProjectFilm reuse (unique project_id+film_id)
    const reuse = await prisma.projectFilm.findUnique({
      where: { project_id_film_id: { project_id: project.id, film_id: film.id } },
    });
    if (!reuse || reuse.id !== projectFilm.id) {
      throw new Error('ProjectFilm reuse lookup failed');
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          brandId: brand.id,
          libraryFilm: {
            id: film.id,
            scenes: film._count.scenes,
            tracks: film._count.tracks,
            sceneNames: librarySceneSnapshot.map((s) => s.name),
          },
          packageId: pkg.id,
          ensure,
          packageFilmId: packageFilm.id,
          projectId: project.id,
          projectFilmId: projectFilm.id,
          clone: {
            first: first.summary,
            second: second.summary,
            instanceScenes: instanceScenes.length,
            instanceTracks,
            mutatedInstanceName: mutatedName,
          },
          libraryUnchanged: true,
        },
        null,
        2,
      ),
    );
    console.log('PF-24/25 verify clone isolation: PASS');
  } finally {
    for (const projectFilmId of created.projectFilmIds) {
      await prisma.projectFilmSceneMomentSubject.deleteMany({
        where: { project_moment: { project_scene: { project_film_id: projectFilmId } } },
      }).catch(() => undefined);
      await prisma.projectCameraSubjectAssignment.deleteMany({
        where: {
          recording_setup: {
            project_moment: { project_scene: { project_film_id: projectFilmId } },
          },
        },
      }).catch(() => undefined);
      await prisma.projectMomentRecordingSetup.deleteMany({
        where: { project_moment: { project_scene: { project_film_id: projectFilmId } } },
      }).catch(() => undefined);
      await prisma.projectBeatRecordingSetup.deleteMany({
        where: { project_beat: { project_scene: { project_film_id: projectFilmId } } },
      }).catch(() => undefined);
      await prisma.projectSceneCameraAssignment.deleteMany({
        where: { project_scene: { project_film_id: projectFilmId } },
      }).catch(() => undefined);
      await prisma.projectSceneRecordingSetup.deleteMany({
        where: { project_scene: { project_film_id: projectFilmId } },
      }).catch(() => undefined);
      await prisma.projectFilmSceneSubject.deleteMany({
        where: { project_scene: { project_film_id: projectFilmId } },
      }).catch(() => undefined);
      await prisma.projectFilmSceneLocation.deleteMany({
        where: { project_scene: { project_film_id: projectFilmId } },
      }).catch(() => undefined);
      await prisma.projectFilmSceneMoment.deleteMany({
        where: { project_scene: { project_film_id: projectFilmId } },
      }).catch(() => undefined);
      await prisma.projectFilmSceneBeat.deleteMany({
        where: { project_scene: { project_film_id: projectFilmId } },
      }).catch(() => undefined);
      await prisma.projectFilmScene.deleteMany({ where: { project_film_id: projectFilmId } });
      await prisma.projectFilmTimelineTrack.deleteMany({ where: { project_film_id: projectFilmId } });
      await prisma.projectFilmSubject.deleteMany({ where: { project_film_id: projectFilmId } });
      await prisma.projectFilmLocation.deleteMany({ where: { project_film_id: projectFilmId } });
      await prisma.projectFilmEquipmentAssignment.deleteMany({
        where: { project_film_id: projectFilmId },
      });
      await prisma.projectFilmSceneSchedule.deleteMany({ where: { project_film_id: projectFilmId } });
      await prisma.projectFilm.delete({ where: { id: projectFilmId } }).catch(() => undefined);
    }
    for (const projectId of created.projectIds.reverse()) {
      await prisma.projects.delete({ where: { id: projectId } }).catch(() => undefined);
    }
    for (const packageId of created.packageIds.reverse()) {
      await prisma.packageFilm.deleteMany({ where: { package_id: packageId } });
      await prisma.service_packages.delete({ where: { id: packageId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
