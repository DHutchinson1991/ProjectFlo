import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';

export class CreateDayBlueprintSectionDto {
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

export class UpdateDayBlueprintSectionDto extends PartialType(CreateDayBlueprintSectionDto) {}
