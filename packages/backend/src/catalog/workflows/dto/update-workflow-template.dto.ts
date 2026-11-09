import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class UpdateWorkflowTemplateDto {
    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsOptional()
    @IsBoolean()
    is_default?: boolean;

    @IsOptional()
    @IsBoolean()
    is_active?: boolean;
}
