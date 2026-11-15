/**
 * Synthetic booking link. Does not read or write project 133.
 */
import { PrismaClient } from '@prisma/client';
import { linkClonedFilmUsages } from '../src/content/coverage/link-cloned-usages';

const prisma = new PrismaClient();
let projectId = 0;
let packageId = 0;
const filmIds: number[] = [];

async function main() {
  if (!(process.env.DATABASE_URL || '').includes('51214')) throw new Error('Development database only');
  const before = await prisma.projectFilmScene.count({ where: { project_film: { project_id: 133 } } });
  const brand = await prisma.brands.findFirst({ where: { name: { contains: 'Moonrise', mode: 'insensitive' } } });
  const client = await prisma.clients.findFirst({ where: { brand_id: brand!.id }, select: { id: true } });
  if (!brand || !client) throw new Error('Missing brand or client');

  const pkg = await prisma.service_packages.create({
    data: { brand_id: brand.id, name: `PF clone link ${Date.now()}`, is_active: false, contents: {} },
  });
  packageId = pkg.id;
  const eventDay = await prisma.eventDay.findFirst({ where: { brand_id: brand.id } });
  const day = await prisma.packageEventDay.create({
    data: { package_id: pkg.id, event_day_template_id: eventDay!.id, order_index: 0 },
  });
  const activity = await prisma.packageActivity.create({
    data: {
      package_id: pkg.id,
      package_event_day_id: day.id,
      name: 'Ceremony',
      order_index: 0,
      coverage_slots: ['camera-1', 'audio-2'],
    },
  });
  const packageMoment = await prisma.packageActivityMoment.create({
    data: {
      package_activity_id: activity.id,
      name: 'First Kiss',
      order_index: 0,
      coverage_mode: 'CUSTOM',
      custom_coverage_slots: ['camera-2'],
    },
  });
  const film = await prisma.film.create({ data: { brand_id: brand.id, name: 'PF clone film', film_type: 'FEATURE' } });
  filmIds.push(film.id);
  const scene = await prisma.filmScene.create({ data: { film_id: film.id, name: 'Ceremony', mode: 'MOMENTS', order_index: 0 } });
  const libraryMoment = await prisma.sceneMoment.create({
    data: {
      film_scene_id: scene.id,
      name: 'First Kiss',
      order_index: 0,
      package_activity_moment_id: packageMoment.id,
      link_state: 'LINKED',
    },
  });

  const project = await prisma.projects.create({
    data: {
      brand_id: brand.id,
      client_id: client.id,
      project_name: `PF clone link ${Date.now()}`,
      wedding_date: new Date('2027-06-12'),
      source_package_id: pkg.id,
    },
  });
  projectId = project.id;
  const projectDay = await prisma.projectEventDay.create({
      data: { project_id: project.id, event_day_template_id: eventDay!.id, name: 'Wedding day', date: new Date('2027-06-12'), order_index: 0 },
  });
  const projectActivity = await prisma.projectActivity.create({
    data: {
      project_id: project.id,
      project_event_day_id: projectDay.id,
      package_activity_id: activity.id,
      name: 'Ceremony',
      order_index: 0,
      coverage_slots: activity.coverage_slots,
    },
  });
  const projectMoment = await prisma.projectActivityMoment.create({
    data: {
      project_id: project.id,
      project_activity_id: projectActivity.id,
      source_package_moment_id: packageMoment.id,
      name: 'First Kiss',
      order_index: 0,
      coverage_mode: 'CUSTOM',
      custom_coverage_slots: ['camera-2'],
    },
  });
  const projectFilm = await prisma.projectFilm.create({
    data: { project_id: project.id, film_id: film.id, order_index: 0 },
  });
  const projectScene = await prisma.projectFilmScene.create({
    data: {
      project_id: project.id,
      project_film_id: projectFilm.id,
      source_scene_id: scene.id,
      name: 'Ceremony',
      mode: 'MOMENTS',
      order_index: 0,
    },
  });
  const projectUsage = await prisma.projectFilmSceneMoment.create({
    data: {
      project_id: project.id,
      project_scene_id: projectScene.id,
      source_moment_id: libraryMoment.id,
      name: 'First Kiss',
      order_index: 0,
      link_state: 'LINKED',
    },
  });

  await linkClonedFilmUsages(prisma, { projectId: project.id });
  const linked = await prisma.projectFilmSceneMoment.findUnique({ where: { id: projectUsage.id } });
  const catalogue = await prisma.packageActivityMoment.findUnique({ where: { id: packageMoment.id } });
  const historical = await prisma.projectFilmScene.count({ where: { project_film: { project_id: 133 } } });
  if (linked?.project_activity_moment_id !== projectMoment.id) throw new Error('Booking film was not linked to the booking moment');
  if (catalogue?.custom_coverage_slots.join(',') !== 'camera-2') throw new Error('Catalogue moment changed');
  if (historical !== before) throw new Error('Project 133 changed');
  console.log(JSON.stringify({
    projectId,
    linkedTo: linked?.project_activity_moment_id,
    catalogueSlots: catalogue?.custom_coverage_slots,
    project133Scenes: historical,
  }));

  await prisma.projectFilmSceneMoment.updateMany({
    where: { project_id: project.id },
    data: { project_activity_moment_id: null },
  });
  await prisma.projects.delete({ where: { id: project.id } });
  projectId = 0;
  await prisma.service_packages.delete({ where: { id: pkg.id } });
  packageId = 0;
  await prisma.film.delete({ where: { id: film.id } });
  filmIds.length = 0;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (projectId) {
      await prisma.projectFilmSceneMoment.updateMany({
        where: { project_id: projectId },
        data: { project_activity_moment_id: null },
      }).catch(() => undefined);
      await prisma.projects.delete({ where: { id: projectId } }).catch(() => undefined);
    }
    if (packageId) await prisma.service_packages.delete({ where: { id: packageId } }).catch(() => undefined);
    if (filmIds.length) await prisma.film.deleteMany({ where: { id: { in: filmIds } } }).catch(() => undefined);
    await prisma.$disconnect();
  });
