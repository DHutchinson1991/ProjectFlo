import { IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';

export class CreateWorkflowTemplateDto {
    @IsInt()
    brand_id: number;

    @IsString()
    name: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsOptional()
    @IsBoolean()
    is_default?: boolean;
}

export class CreateWorkflowFromLibraryDto {
    @IsInt()
    brand_id: number;

    @IsOptional()
    @IsString()
    name?: string;
}
