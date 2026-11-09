import { IsBoolean, IsInt, IsNumber, IsOptional, IsString } from 'class-validator';

export class UpdateTemplateTaskDto {
    @IsOptional()
    @IsNumber()
    override_hours?: number | null;

    @IsOptional()
    @IsString()
    override_assignee_role?: string | null;

    @IsOptional()
    @IsInt()
    order_index?: number;

    @IsOptional()
    @IsBoolean()
    is_required?: boolean;

    @IsOptional()
    @IsString()
    phase?: string;
}
