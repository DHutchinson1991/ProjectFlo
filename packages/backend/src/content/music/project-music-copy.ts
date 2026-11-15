import { MusicType } from '@prisma/client';

type CatalogueMusic = {
  music_name?: string | null;
  artist?: string | null;
  duration?: number | null;
  music_type?: string | null;
  overrides_scene_music?: boolean | null;
};

/** Data for a booked scene's own music row. Null when the catalogue scene has no music. */
export function projectSceneMusicData(projectSceneId: number, music: CatalogueMusic | null | undefined) {
  const musicName = music?.music_name?.trim();
  if (!musicName) return null;
  return {
    project_scene_id: projectSceneId,
    music_name: musicName,
    artist: music?.artist?.trim() || null,
    duration: music?.duration ?? null,
    music_type: (music?.music_type as MusicType | undefined) || MusicType.MODERN,
  };
}

/** Data for a booked moment's own music row. Null when the catalogue moment has no music. */
export function projectMomentMusicData(projectMomentId: number, music: CatalogueMusic | null | undefined) {
  const musicName = music?.music_name?.trim();
  if (!musicName) return null;
  return {
    project_moment_id: projectMomentId,
    music_name: musicName,
    artist: music?.artist?.trim() || null,
    duration: music?.duration ?? null,
    music_type: (music?.music_type as MusicType | undefined) || MusicType.MODERN,
    overrides_scene_music: music?.overrides_scene_music ?? true,
  };
}
