/**
 * Synthetic coverage and removal walk. Never updates project 133.
 */
import { PrismaClient } from '@prisma/client';
import {
  removePackageMoment,
  restorePackageMoment,
  setPackageActivityCoverage,
  setPackageMomentCoverage,
} from '../src/content/coverage/moment-lifecycle.service';

const prisma = new PrismaClient();
const createdFilmIds = [];
let packageId = 0;

async function main() {
  if (!(process.env.DATABASE_URL || '').includes('51214')) {
    throw new Error('This walk only runs on the local development database');
  }
  const before133 = await prisma.projectFilmScene.count({ where: { project_film: { project_id: 133 } } });
  const beforeProjectMoments = await prisma.projectActivityMoment.count({ where: { project_id: 133 } });
  const brand = await prisma.brands.findFirst({ where: { name: { contains: 'Moonrise', mode: 'insensitive' } } });
  const eventDay = await prisma.eventDay.findFirst({ where: { brand_id: brand.id }, orderBy: { id: 'asc' } });
  const role = await prisma.subjectRole.findFirst({ select: { id: true } });
  const cameraPosition = await prisma.spaceSlotCameraPosition.findFirst({ select: { id: true } });
  const subjectPosition = await prisma.spaceSlotSubjectPosition.findFirst({ select: { id: true } });
  if (!brand || !eventDay || !role || !cameraPosition || !subjectPosition) throw new Error('Missing local fixtures');

  const pkg = await prisma.service_packages.create({
    data: { brand_id: brand.id, name: `PF coverage ${Date.now()}`, is_active: false, contents: {} },
  });
  packageId = pkg.id;
  const day = await prisma.packageEventDay.create({
    data: { package_id: pkg.id, event_day_template_id: eventDay.id, order_index: 0 },
  });
  const activity = await prisma.packageActivity.create({
    data: { package_id: pkg.id, package_event_day_id: day.id, name: 'Ceremony', order_index: 0, coverage_slots: ['camera-1'] },
  });
  const moment = await prisma.packageActivityMoment.create({
    data: { package_activity_id: activity.id, name: 'First Kiss', order_index: 0 },
  });
  const action = await prisma.packageActivityMomentAction.create({
    data: { package_activity_moment_id: moment.id, subject_role_id: role.id, action_text: 'The couple kiss' },
  });
  const floorCamera = await prisma.spaceSlotMomentCamera.create({
    data: { camera_position_id: cameraPosition.id, moment_id: moment.id, x: 10, y: 20 },
  });
  const floorSubject = await prisma.spaceSlotMomentSubject.create({
    data: { subject_position_id: subjectPosition.id, moment_id: moment.id, x: 3, y: 4 },
  });

  const ceremonyFilm = await prisma.film.create({ data: { brand_id: brand.id, name: 'PF Ceremony Film', film_type: 'FEATURE' } });
  const highlightsFilm = await prisma.film.create({ data: { brand_id: brand.id, name: 'PF Highlights Film', film_type: 'MONTAGE' } });
  createdFilmIds.push(ceremonyFilm.id, highlightsFilm.id);
  for (const film of [ceremonyFilm, highlightsFilm]) {
    await prisma.filmTimelineTrack.createMany({
      data: [
        { film_id: film.id, name: 'Camera 1', type: 'VIDEO', order_index: 0 },
        { film_id: film.id, name: 'Camera 2', type: 'VIDEO', order_index: 1 },
        { film_id: film.id, name: 'Audio 1', type: 'AUDIO', order_index: 2 },
        { film_id: film.id, name: 'Audio 2', type: 'AUDIO', order_index: 3 },
      ],
    });
  }
  const ceremonyScene = await prisma.filmScene.create({
    data: { film_id: ceremonyFilm.id, name: 'Ceremony', mode: 'MOMENTS', order_index: 0 },
  });
  const highlightsScene = await prisma.filmScene.create({
    data: { film_id: highlightsFilm.id, name: 'Highlights', mode: 'MONTAGE', order_index: 0 },
  });
  const ceremonyUsage = await prisma.sceneMoment.create({
    data: {
      film_scene_id: ceremonyScene.id,
      name: 'First Kiss',
      order_index: 0,
      package_activity_moment_id: moment.id,
      link_state: 'LINKED',
    },
  });
  const savedSetup = await prisma.momentRecordingSetup.create({
    data: { moment_id: ceremonyUsage.id, audio_track_ids: [1], graphics_enabled: false, coverage_origin: 'SAVED' },
  });
  const highlightsUsage = await prisma.sceneMoment.create({
    data: {
      film_scene_id: highlightsScene.id,
      name: 'First Kiss',
      order_index: 0,
      package_activity_moment_id: moment.id,
      link_state: 'LINKED',
    },
  });
  await prisma.momentMusic.create({
    data: { moment_id: highlightsUsage.id, music_name: 'Processional piano', music_type: 'MODERN' },
  });

  await setPackageActivityCoverage(prisma, activity.id, ['camera-1', 'camera-2', 'audio-1', 'audio-2']);
  const savedAfter = await prisma.momentRecordingSetup.findUnique({ where: { id: savedSetup.id } });
  const inherited = await prisma.momentRecordingSetup.findUnique({
    where: { moment_id: highlightsUsage.id },
    include: { camera_assignments: true },
  });
  if (savedAfter.audio_track_ids.join(',') !== '1' || savedAfter.coverage_origin !== 'SAVED') {
    throw new Error('Saved camera choice was rewritten');
  }
  if (inherited.coverage_origin !== 'INHERITED' || inherited.camera_assignments.length !== 2 || inherited.audio_track_ids.length !== 2) {
    throw new Error(`Inherited coverage was not applied: ${JSON.stringify(inherited)}`);
  }

  await setPackageMomentCoverage(prisma, moment.id, 'CUSTOM', []);
  const customSaved = await prisma.momentRecordingSetup.findUnique({ where: { moment_id: highlightsUsage.id } });
  if (customSaved.coverage_origin !== 'SAVED' || customSaved.audio_track_ids.length !== 0) {
    throw new Error('Custom empty coverage did not stay empty');
  }
  await setPackageMomentCoverage(prisma, moment.id, 'INHERIT', []);

  await removePackageMoment(prisma, moment.id);
  const removed = await prisma.packageActivityMoment.findUnique({ where: { id: moment.id } });
  const actionAfter = await prisma.packageActivityMomentAction.findUnique({ where: { id: action.id } });
  const cameraAfter = await prisma.spaceSlotMomentCamera.findUnique({ where: { id: floorCamera.id } });
  const subjectAfter = await prisma.spaceSlotMomentSubject.findUnique({ where: { id: floorSubject.id } });
  const musicAfter = await prisma.momentMusic.findUnique({ where: { moment_id: highlightsUsage.id } });
  const review = await prisma.sceneMoment.findMany({
    where: { id: { in: [ceremonyUsage.id, highlightsUsage.id] } },
    select: { link_state: true, package_activity_moment_id: true },
  });
  if (!removed?.removed_at) throw new Error('Moment row was deleted');
  if (!actionAfter || !cameraAfter || !subjectAfter || !musicAfter) throw new Error('Dependent planning or music was destroyed');
  if (review.some((row) => row.link_state !== 'NEEDS_REVIEW' || row.package_activity_moment_id !== moment.id)) {
    throw new Error(`Film links were not preserved: ${JSON.stringify(review)}`);
  }

  await restorePackageMoment(prisma, moment.id);
  const restored = await prisma.sceneMoment.findFirst({ where: { id: ceremonyUsage.id } });
  if (restored.link_state !== 'LINKED' || restored.package_activity_moment_id !== moment.id) {
    throw new Error('Restore did not clear the review');
  }

  const after133 = await prisma.projectFilmScene.count({ where: { project_film: { project_id: 133 } } });
  const afterProjectMoments = await prisma.projectActivityMoment.count({ where: { project_id: 133 } });
  if (after133 !== before133 || afterProjectMoments !== beforeProjectMoments) {
    throw new Error('Project 133 changed');
  }
  console.log(JSON.stringify({
    packageId,
    savedAudio: savedAfter.audio_track_ids,
    inheritedCameras: inherited.camera_assignments.length,
    inheritedAudio: inherited.audio_track_ids.length,
    review: review.map((row) => row.link_state),
    restored: restored.link_state,
    project133Scenes: after133,
  }));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (packageId) {
      await prisma.service_packages.delete({ where: { id: packageId } }).catch(() => undefined);
    }
    if (createdFilmIds.length) {
      await prisma.film.deleteMany({ where: { id: { in: createdFilmIds } } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });
