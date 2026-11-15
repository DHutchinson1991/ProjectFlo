/**
 * Database walk for Generate filming scenes from schedule.
 * Uses disposable packages 397/398 when present. Never updates project 133.
 */
import { PrismaClient } from '@prisma/client';
import { generateFilmingScenesFromSchedule } from '../src/content/schedule/services/generate-filming-scenes-from-schedule';
import { ProjectFilmCloneService } from '../src/workflow/projects/project-film-clone.service';
import { ProjectPackageCloneService } from '../src/workflow/projects/project-package-clone.service';

async function main() {
  const prisma = new PrismaClient();
  const createdProjectIds: number[] = [];
  const createdFilmIds: number[] = [];
  let packageId = 0;
  let emptyPackageId = 0;
  try {
    const active = await prisma.service_packages.findFirst({
      where: { name: { startsWith: 'PF scene gen ' }, NOT: { name: { contains: 'empty' } } },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    const emptyPkg = await prisma.service_packages.findFirst({
      where: { name: { startsWith: 'PF scene gen empty' } },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    if (!active || !emptyPkg) throw new Error('Run pf-24-25-scene-gen-fixture.ts first');
    const packageFilmRow = await prisma.packageFilm.findFirst({
      where: { package_id: active.id },
      select: { id: true },
    });
    const emptyFilmRow = await prisma.packageFilm.findFirst({
      where: { package_id: emptyPkg.id },
      select: { id: true },
    });
    if (!packageFilmRow || !emptyFilmRow) throw new Error('Fixture package films missing');
    packageId = active.id;
    emptyPackageId = emptyPkg.id;
    const packageFilmId = packageFilmRow.id;
    const emptyPackageFilmId = emptyFilmRow.id;

    const libraryBefore = await prisma.filmScene.findMany({
      where: { film_id: 1 },
      select: { id: true, name: true },
      orderBy: { order_index: 'asc' },
    });
    const sharingBefore = await prisma.packageFilm.findMany({
      where: { film_id: 1, package_id: { notIn: [packageId, emptyPackageId] } },
      select: { id: true, package_id: true, film_id: true },
    });
    const project133Before = await prisma.projectFilm.findMany({
      where: { project_id: 133 },
      select: { id: true, film_id: true, _count: { select: { instance_scenes: true } } },
    });

    const first = await generateFilmingScenesFromSchedule(prisma, packageFilmId);
    const second = await generateFilmingScenesFromSchedule(prisma, packageFilmId);
    const empty = await generateFilmingScenesFromSchedule(prisma, emptyPackageFilmId);

    const libraryAfter = await prisma.filmScene.findMany({
      where: { film_id: 1 },
      select: { id: true, name: true },
      orderBy: { order_index: 'asc' },
    });
    const sharingAfter = await prisma.packageFilm.findMany({
      where: { id: { in: sharingBefore.map((row) => row.id) } },
      select: { id: true, package_id: true, film_id: true },
    });
    const packageFilm = await prisma.packageFilm.findUnique({
      where: { id: packageFilmId },
      select: { film_id: true },
    });
    const contents = await prisma.service_packages.findUnique({
      where: { id: packageId },
      select: { contents: true },
    });
    const linkedId = (contents?.contents as { items?: Array<{ config?: { linked_film_id?: number } }> })
      ?.items?.[0]?.config?.linked_film_id;
    const scenes = packageFilm
      ? await prisma.filmScene.findMany({
          where: { film_id: packageFilm.film_id },
          select: { id: true, name: true, source_activity_id: true },
          orderBy: { order_index: 'asc' },
        })
      : [];
    const schedules = await prisma.packageFilmSceneSchedule.findMany({
      where: { package_film_id: packageFilmId },
      select: { scene_id: true, package_activity_id: true, scene: { select: { name: true } } },
      orderBy: { id: 'asc' },
    });

    if (JSON.stringify(libraryBefore) !== JSON.stringify(libraryAfter)) {
      throw new Error('Library film 1 scenes changed');
    }
    if (JSON.stringify(sharingBefore) !== JSON.stringify(sharingAfter)) {
      throw new Error('Another package’s film link changed');
    }
    if (!first.forkedFilmId || first.forkedFilmId === 1) {
      throw new Error('Expected a package-owned film copy');
    }
    if (packageFilm?.film_id !== first.forkedFilmId || linkedId !== first.forkedFilmId) {
      throw new Error('Copied film was not linked back to the package');
    }
    if (first.created < 3) throw new Error(`Expected new scenes for uncovered activities, created ${first.created}`);
    const sceneNames = scenes.map((scene) => scene.name);
    if (sceneNames.filter((name) => name === 'Ceremony').length !== 1) {
      throw new Error(`Ceremony was duplicated: ${sceneNames.join(', ')}`);
    }
    if (second.created !== 0) throw new Error('Second generate created duplicates');
    const generatedNames = schedules.map((row) => row.scene.name);
    for (const name of ['Bridal Preparation', 'Ceremony', 'Speeches', 'First Dance']) {
      if (!generatedNames.includes(name)) throw new Error(`Missing scene ${name}`);
    }
    if (new Set(schedules.map((row) => row.package_activity_id)).size !== schedules.length) {
      throw new Error('Duplicate activity links');
    }
    if (empty.activityCount !== 0 || empty.forkedFilmId != null) {
      throw new Error('Empty schedule should not copy the film or add scenes');
    }
    const emptyFilm = await prisma.packageFilm.findUnique({ where: { id: emptyPackageFilmId }, select: { film_id: true } });
    if (emptyFilm?.film_id !== 1) throw new Error('Empty package film was retargeted');

    createdFilmIds.push(first.forkedFilmId);

    const client = await prisma.clients.findFirst({
      where: { brand_id: 1 },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    if (!client) throw new Error('No client');
    const project = await prisma.projects.create({
      data: {
        brand_id: 1,
        client_id: client.id,
        project_name: `PF scene gen booking ${Date.now()}`,
        source_package_id: packageId,
        wedding_date: new Date('2099-07-01T12:00:00.000Z'),
      },
      select: { id: true },
    });
    createdProjectIds.push(project.id);

    const cloneService = new ProjectPackageCloneService(
      prisma as never,
      new ProjectFilmCloneService(prisma as never),
    );
    await cloneService.clonePackageToProject(project.id, packageId);

    const booked = await prisma.projectFilm.findMany({
      where: { project_id: project.id },
      select: {
        id: true,
        film_id: true,
        instance_scenes: { select: { name: true }, orderBy: { order_index: 'asc' } },
      },
    });
    const bookedNames = booked.flatMap((row) => row.instance_scenes.map((scene) => scene.name));
    for (const name of ['Bridal Preparation', 'Ceremony', 'Speeches', 'First Dance']) {
      if (!bookedNames.includes(name)) throw new Error(`Booking did not inherit ${name}`);
    }
    if (booked.some((row) => row.film_id === 1)) {
      throw new Error('Booking cloned the shared library film instead of the package copy');
    }

    const project133After = await prisma.projectFilm.findMany({
      where: { project_id: 133 },
      select: { id: true, film_id: true, _count: { select: { instance_scenes: true } } },
    });
    if (JSON.stringify(project133Before) !== JSON.stringify(project133After)) {
      throw new Error('Project 133 changed');
    }

    console.log(JSON.stringify({
      ok: true,
      first: { created: first.created, forkedFilmId: first.forkedFilmId, scenes: first.scenes.map((s) => s.name) },
      secondCreated: second.created,
      persistedScenes: scenes.map((scene) => scene.name),
      scheduleLinks: schedules.map((row) => ({ activityId: row.package_activity_id, scene: row.scene.name })),
      empty,
      libraryUnchanged: true,
      otherPackagesUnchanged: sharingBefore.length,
      bookingProjectId: project.id,
      bookedSceneNames: bookedNames,
      project133Unchanged: true,
    }, null, 2));
    console.log('PF-24/25 scene generation walk: PASS');
  } finally {
    for (const projectId of createdProjectIds) {
      await prisma.projects.delete({ where: { id: projectId } }).catch(() => undefined);
    }
    for (const id of [packageId, emptyPackageId]) {
      if (!id) continue;
      await prisma.packageFilm.deleteMany({ where: { package_id: id } }).catch(() => undefined);
      await prisma.service_packages.delete({ where: { id } }).catch(() => undefined);
    }
    for (const filmId of createdFilmIds) {
      if (filmId === 1) continue;
      await prisma.film.delete({ where: { id: filmId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
