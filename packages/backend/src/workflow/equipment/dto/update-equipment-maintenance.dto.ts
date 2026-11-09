import { IsDateString, IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateEquipmentMaintenanceDto {
    @IsOptional()
    @IsString()
    maintenance_type?: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsOptional()
    @IsDateString()
    scheduled_date?: string;

    @IsOptional()
    @IsDateString()
    completed_date?: string;

    @IsOptional()
    @IsString()
    performed_by?: string;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Type(() => Number)
    cost?: number;

    @IsOptional()
    @IsIn(['Scheduled', 'In_Progress', 'Completed', 'Cancelled'])
    status?: 'Scheduled' | 'In_Progress' | 'Completed' | 'Cancelled';

    @IsOptional()
    @IsString()
    notes?: string;
}
