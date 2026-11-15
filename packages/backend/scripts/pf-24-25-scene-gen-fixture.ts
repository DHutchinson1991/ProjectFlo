/**
 * Disposable package for the "Generate filming scenes from schedule" walk.
 * Shares library film 1 with existing packages so generation must copy the film.
 * Does not touch project 133.
 */
import { PrismaClient } from '@prisma/client';

async function main() {
  const prisma = new PrismaClient();
  try {
    const brand = await prisma.brands.findFirst({
      where: { name: { contains: 'Moonrise', mode: 'insensitive' } },
      select: { id: true },
    });
    if (!brand) throw new Error('No brand');
    const film = await prisma.film.findFirst({
      where: { id: 1, brand_id: brand.id },
      select: { id: true, name: true, _count: { select: { scenes: true } } },
    });
    if (!film) throw new Error('Library film 1 missing');
    const eventDay = await prisma.eventDay.findFirst({
      where: { brand_id: brand.id },
      select: { id: true, name: true },
      orderBy: { id: 'asc' },
    });
    if (!eventDay) throw new Error('No event day template');

    const before133 = await prisma.projectFilmScene.count({
      where: { project_film: { project_id: 133 } },
    });
    const otherPackages = await prisma.packageFilm.count({ where: { film_id: film.id } });

    const pkg = await prisma.service_packages.create({
      data: {
        brand_id: brand.id,
        name: `PF scene gen ${Date.now()}`,
        is_active: false,
        contents: {
          items: [
            {
              id: 'scene-gen-film',
              type: 'film',
              referenceId: film.id,
              description: film.name,
              config: { linked_film_id: film.id },
            },
          ],
        },
      },
    });
    const day = await prisma.packageEventDay.create({
      data: { package_id: pkg.id, event_day_template_id: eventDay.id, order_index: 0 },
    });
    const names = ['Bridal Preparation', 'Ceremony', 'Speeches', 'First Dance'];
    for (const [index, name] of names.entries()) {
      await prisma.packageActivity.create({
        data: {
          package_id: pkg.id,
          package_event_day_id: day.id,
          name,
          order_index: index,
          duration_minutes: 30 + index * 10,
          start_time: `${9 + index}:00`,
        },
      });
    }
    const packageFilm = await prisma.packageFilm.create({
      data: { package_id: pkg.id, film_id: film.id, order_index: 0 },
    });
    await prisma.service_packages.update({
      where: { id: pkg.id },
      data: {
        contents: {
          items: [
            {
              id: 'scene-gen-film',
              type: 'film',
              referenceId: film.id,
              description: film.name,
              config: { linked_film_id: film.id, package_film_id: packageFilm.id },
            },
          ],
        },
      },
    });

    const empty = await prisma.service_packages.create({
      data: {
        brand_id: brand.id,
        name: `PF scene gen empty ${Date.now()}`,
        is_active: false,
        contents: {
          items: [
            {
              id: 'empty-film',
              type: 'film',
              referenceId: film.id,
              description: film.name,
              config: { linked_film_id: film.id },
            },
          ],
        },
      },
    });
    const emptyFilm = await prisma.packageFilm.create({
      data: { package_id: empty.id, film_id: film.id, order_index: 0 },
    });

    console.log(JSON.stringify({
      packageId: pkg.id,
      packageFilmId: packageFilm.id,
      emptyPackageId: empty.id,
      emptyPackageFilmId: emptyFilm.id,
      libraryFilm: film,
      otherPackagesSharingFilm: otherPackages,
      project133InstanceScenes: before133,
      eventDay,
      open: `/packages/${pkg.id}?mode=edit&tab=content`,
    }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
