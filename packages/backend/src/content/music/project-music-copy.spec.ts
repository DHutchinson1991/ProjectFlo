import { projectMomentMusicData, projectSceneMusicData } from './project-music-copy';

describe('booked film music copy', () => {
  it('copies catalogue scene and moment music onto the booked film', () => {
    expect(projectSceneMusicData(866, {
      music_name: 'Holocene',
      artist: 'Bon Iver',
      duration: null,
      music_type: 'MODERN',
    })).toEqual({
      project_scene_id: 866,
      music_name: 'Holocene',
      artist: 'Bon Iver',
      duration: null,
      music_type: 'MODERN',
    });

    expect(projectMomentMusicData(898, {
      music_name: 'Canon in D',
      artist: null,
      music_type: 'MODERN',
      overrides_scene_music: true,
    })).toMatchObject({
      project_moment_id: 898,
      music_name: 'Canon in D',
      artist: null,
      overrides_scene_music: true,
    });
  });

  it('does not invent music when the catalogue row has none', () => {
    expect(projectSceneMusicData(1, null)).toBeNull();
    expect(projectMomentMusicData(1, { music_name: '   ' })).toBeNull();
  });
});
