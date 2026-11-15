import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateScheduleSectionDto {
  @IsString()
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  color?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  order_index?: number;
}

export class UpdateScheduleSectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  color?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  order_index?: number;
}
