import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const packages = await prisma.service_packages.findMany({
  where: { name: { startsWith: 'PF coverage ' } },
  select: { id: true, name: true },
});
const films = await prisma.film.findMany({
  where: { name: { in: ['PF Ceremony Film', 'PF Highlights Film'] } },
  select: { id: true, name: true },
});
const scenes133 = await prisma.projectFilmScene.count({ where: { project_film: { project_id: 133 } } });
console.log(JSON.stringify({ packages, films, scenes133 }));
if (packages.length) {
  await prisma.service_packages.deleteMany({ where: { id: { in: packages.map((row) => row.id) } } });
}
if (films.length) {
  await prisma.film.deleteMany({ where: { id: { in: films.map((row) => row.id) } } });
}
await prisma.$disconnect();
