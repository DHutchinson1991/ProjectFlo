import { IsDateString, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateEquipmentRentalDto {
    @IsInt()
    @Type(() => Number)
    equipment_id!: number;

    @IsOptional()
    @IsInt()
    @Type(() => Number)
    project_id?: number;

    @IsString()
    renter_name!: string;

    @IsOptional()
    @IsString()
    renter_contact?: string;

    @IsDateString()
    start_date!: string;

    @IsDateString()
    end_date!: string;

    @IsNumber()
    @Min(0)
    @Type(() => Number)
    daily_rate!: number;

    @IsNumber()
    @Min(0)
    @Type(() => Number)
    total_cost!: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Type(() => Number)
    deposit_amount?: number;

    @IsOptional()
    @IsString()
    notes?: string;
}
