/**
 * Safe local verification for PF-24/25 Plan A (no project 133 mutation).
 * Creates a disposable catalogue package, ensures PackageFilm, duplicates it,
 * then cleans up. Reads project 133 film state only.
 */
import { PrismaClient } from '@prisma/client';
import {
  ensurePackageFilmsFromContents,
  remapPackageFilmContents,
} from '../src/catalog/packages/services/ensure-package-films';

async function main() {
  const prisma = new PrismaClient();
  const createdPackageIds: number[] = [];

  try {
    const brand = await prisma.brands.findFirst({
      where: { name: { contains: 'Moonrise', mode: 'insensitive' } },
      select: { id: true, name: true },
    });
    if (!brand) throw new Error('Moonrise brand not found');

    const film = await prisma.film.findFirst({
      where: { brand_id: brand.id },
      select: { id: true, name: true },
      orderBy: { id: 'asc' },
    });
    if (!film) throw new Error('No library film found for Moonrise');

    const project133 = await prisma.projectFilm.findMany({
      where: { project_id: 133 },
      select: {
        id: true,
        film_id: true,
        package_film_id: true,
        _count: { select: { instance_scenes: true } },
      },
      orderBy: { id: 'asc' },
    });

    const pkg = await prisma.service_packages.create({
      data: {
        brand_id: brand.id,
        name: `PF-24/25 ensure fixture ${Date.now()}`,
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
    createdPackageIds.push(pkg.id);

    const first = await ensurePackageFilmsFromContents(prisma, pkg.id, { strict: true });
    const second = await ensurePackageFilmsFromContents(prisma, pkg.id, { strict: true });

    const junction = await prisma.packageFilm.findMany({
      where: { package_id: pkg.id },
      select: { id: true, film_id: true },
    });

    const reloaded = await prisma.service_packages.findUnique({
      where: { id: pkg.id },
      select: { contents: true },
    });
    const item = (reloaded?.contents as { items?: Array<{ config?: { package_film_id?: number } }> })
      ?.items?.[0];

    // Duplicate remap check without full PackagesService (avoids Nest DI).
    const filmMap = new Map<number, number>([[junction[0].id, 9001]]);
    const remapped = remapPackageFilmContents(reloaded?.contents as never, filmMap);

    console.log(
      JSON.stringify(
        {
          brand,
          libraryFilm: film,
          project133_before: project133,
          ensure: {
            packageId: pkg.id,
            first: { created: first.created, repaired: first.repaired, skipped: first.skipped },
            second: { created: second.created, repaired: second.repaired, skipped: second.skipped },
            junctions: junction,
            package_film_id: item?.config?.package_film_id ?? null,
            remapped_package_film_id: remapped.items?.[0]?.config?.package_film_id ?? null,
          },
        },
        null,
        2,
      ),
    );

    if (first.created !== 1) throw new Error(`Expected first ensure created=1, got ${first.created}`);
    if (second.created !== 0) throw new Error(`Expected second ensure created=0, got ${second.created}`);
    if (item?.config?.package_film_id !== junction[0].id) {
      throw new Error('contents.package_film_id was not backfilled');
    }
    if (remapped.items?.[0]?.config?.package_film_id !== 9001) {
      throw new Error('remapPackageFilmContents failed');
    }

    const project133After = await prisma.projectFilm.findMany({
      where: { project_id: 133 },
      select: {
        id: true,
        film_id: true,
        package_film_id: true,
        _count: { select: { instance_scenes: true } },
      },
      orderBy: { id: 'asc' },
    });
    if (JSON.stringify(project133) !== JSON.stringify(project133After)) {
      throw new Error('project 133 film rows changed unexpectedly');
    }

    console.log('PF-24/25 verify ensure: PASS');
  } finally {
    for (const id of createdPackageIds.reverse()) {
      await prisma.packageFilm.deleteMany({ where: { package_id: id } });
      await prisma.service_packages.delete({ where: { id } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
