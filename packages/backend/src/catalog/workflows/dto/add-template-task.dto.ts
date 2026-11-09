import { IsBoolean, IsInt, IsNumber, IsOptional, IsString } from 'class-validator';

export class AddTemplateTaskDto {
    @IsInt()
    task_library_id: number;

    @IsOptional()
    @IsString()
    phase?: string;

    @IsOptional()
    @IsNumber()
    override_hours?: number;

    @IsOptional()
    @IsString()
    override_assignee_role?: string;

    @IsOptional()
    @IsInt()
    order_index?: number;

    @IsOptional()
    @IsBoolean()
    is_required?: boolean;
}
