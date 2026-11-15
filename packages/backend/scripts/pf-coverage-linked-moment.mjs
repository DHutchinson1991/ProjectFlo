import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const row = await prisma.sceneMoment.findFirst({
  where: { package_activity_moment_id: { not: null } },
  select: {
    id: true,
    name: true,
    link_state: true,
    package_activity_moment_id: true,
    film_scene: { select: { id: true, film_id: true, name: true, mode: true, film: { select: { name: true } } } },
  },
});
const schedule = row
  ? await prisma.packageFilmSceneSchedule.findFirst({
      where: { scene_id: row.film_scene.id },
      select: { package_film: { select: { package_id: true } } },
    })
  : null;
console.log(JSON.stringify({ row, packageId: schedule?.package_film.package_id ?? null }));
await prisma.$disconnect();
