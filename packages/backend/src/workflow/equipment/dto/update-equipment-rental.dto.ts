import { IsBoolean, IsDateString, IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateEquipmentRentalDto {
    @IsOptional()
    @IsString()
    renter_name?: string;

    @IsOptional()
    @IsString()
    renter_contact?: string;

    @IsOptional()
    @IsDateString()
    start_date?: string;

    @IsOptional()
    @IsDateString()
    end_date?: string;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Type(() => Number)
    daily_rate?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Type(() => Number)
    total_cost?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Type(() => Number)
    deposit_amount?: number;

    @IsOptional()
    @IsBoolean()
    deposit_returned?: boolean;

    @IsOptional()
    @IsIn(['Active', 'Completed', 'Cancelled'])
    status?: 'Active' | 'Completed' | 'Cancelled';

    @IsOptional()
    @IsString()
    notes?: string;
}
