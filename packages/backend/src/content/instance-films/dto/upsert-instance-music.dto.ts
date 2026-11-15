import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

const MUSIC_TYPES = ['NONE', 'SCENE_MATCHED', 'ORCHESTRAL', 'PIANO', 'MODERN', 'VINTAGE', 'CLASSICAL', 'JAZZ', 'ACOUSTIC', 'ELECTRONIC', 'CUSTOM'] as const;

export class UpsertInstanceMusicDto {
  @IsString()
  music_name: string;

  @IsOptional()
  @IsString()
  artist?: string;

  @IsOptional()
  @IsIn(MUSIC_TYPES)
  music_type?: (typeof MUSIC_TYPES)[number];

  @IsOptional()
  @IsBoolean()
  overrides_scene_music?: boolean;
}
