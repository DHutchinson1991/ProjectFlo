import { PrismaClient } from '@prisma/client';
import { ProjectFilmCloneService } from '../src/workflow/projects/project-film-clone.service';

async function main() {
  const prisma = new PrismaClient();
  try {
    const pf = await prisma.projectFilm.findUnique({
      where: { id: 529 },
      include: {
        film: { select: { id: true, name: true, _count: { select: { scenes: true } } } },
        _count: { select: { instance_scenes: true, instance_tracks: true } },
      },
    });
    console.log('before', JSON.stringify(pf, null, 2));

    if (!pf?.film_id) throw new Error('missing film');

    if ((pf._count.instance_scenes ?? 0) === 0 && (pf.film?._count.scenes ?? 0) > 0) {
      const clone = new ProjectFilmCloneService(prisma as never);
      const result = await clone.cloneFilmContent(
        { projectId: 133, projectFilmId: pf.id },
        pf.film_id,
      );
      console.log('clone', JSON.stringify(result.summary, null, 2));
    } else {
      console.log('clone_skipped');
    }

    const after = await prisma.projectFilm.findUnique({
      where: { id: 529 },
      include: {
        film: { select: { id: true, name: true, _count: { select: { scenes: true } } } },
        _count: { select: { instance_scenes: true, instance_tracks: true } },
      },
    });
    console.log('after', JSON.stringify(after, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
