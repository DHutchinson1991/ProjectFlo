import { IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

export class PlaceWeddingFilmDto {
  @IsString()
  @MinLength(1)
  key: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(6)
  camera_count?: number;
}

export class RenameWeddingFilmDto {
  @IsString()
  title: string;
}
