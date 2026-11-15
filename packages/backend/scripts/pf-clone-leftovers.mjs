import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const packages = await prisma.service_packages.findMany({
  where: { name: { startsWith: 'PF clone link ' } },
  select: { id: true },
});
const projects = await prisma.projects.findMany({
  where: { project_name: { startsWith: 'PF clone link ' } },
  select: { id: true },
});
const films = await prisma.film.findMany({
  where: { name: 'PF clone film' },
  select: { id: true },
});
if (projects.length) {
  await prisma.projectFilmSceneMoment.updateMany({
    where: { project_id: { in: projects.map((row) => row.id) } },
    data: { project_activity_moment_id: null },
  });
  await prisma.projects.deleteMany({ where: { id: { in: projects.map((row) => row.id) } } });
}
if (packages.length) await prisma.service_packages.deleteMany({ where: { id: { in: packages.map((row) => row.id) } } });
if (films.length) await prisma.film.deleteMany({ where: { id: { in: films.map((row) => row.id) } } });
const scenes133 = await prisma.projectFilmScene.count({ where: { project_film: { project_id: 133 } } });
console.log(JSON.stringify({ removedPackages: packages.length, removedProjects: projects.length, removedFilms: films.length, scenes133 }));
await prisma.$disconnect();
