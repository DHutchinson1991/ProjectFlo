import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNumber, IsOptional, IsString, MinLength } from 'class-validator';

export class CreatePackageDeliverableDto {
  @IsString()
  @MinLength(1)
  name: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  price?: number;
}

export class UpdatePackageDeliverableDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  price?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  order_index?: number;
}

export class ReorderPackagesDto {
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  ordered_ids: number[];
}
