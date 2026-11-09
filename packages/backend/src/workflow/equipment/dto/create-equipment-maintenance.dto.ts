import { IsDateString, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateEquipmentMaintenanceDto {
    @IsInt()
    @Type(() => Number)
    equipment_id!: number;

    @IsString()
    maintenance_type!: string;

    @IsString()
    description!: string;

    @IsDateString()
    scheduled_date!: string;

    @IsOptional()
    @IsString()
    performed_by?: string;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Type(() => Number)
    cost?: number;

    @IsOptional()
    @IsString()
    notes?: string;
}
