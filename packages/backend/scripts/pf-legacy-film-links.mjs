import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
if (!(process.env.DATABASE_URL || '').includes('51214')) throw new Error('Development database only');

const projectMoments = await prisma.projectFilmSceneMoment.groupBy({
  by: ['link_state'],
  _count: true,
});
const withProjectMoment = await prisma.projectFilmSceneMoment.count({ where: { project_activity_moment_id: { not: null } } });
const legacyCatalogue = await prisma.projectFilmSceneMoment.count({
  where: { project_activity_moment_id: null, source_moment_id: { not: null } },
});
const neither = await prisma.projectFilmSceneMoment.count({
  where: { project_activity_moment_id: null, source_moment_id: null },
});
const project133 = await prisma.projectFilmSceneMoment.findMany({
  where: { project_id: 133 },
  select: { id: true, name: true, link_state: true, source_moment_id: true, project_activity_moment_id: true },
});
const beats = await prisma.projectFilmSceneBeat.groupBy({ by: ['link_state'], _count: true });
const beatsWithProjectMoment = await prisma.projectFilmSceneBeat.count({ where: { project_activity_moment_id: { not: null } } });

console.log(JSON.stringify({
  projectMoments,
  withProjectMoment,
  legacyCatalogue,
  neither,
  project133,
  beats,
  beatsWithProjectMoment,
}, null, 2));
await prisma.$disconnect();
