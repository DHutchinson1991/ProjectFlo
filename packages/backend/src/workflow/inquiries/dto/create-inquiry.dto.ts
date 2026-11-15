import { IsString, IsEmail, IsOptional, IsDateString, IsEnum, IsInt, IsBoolean, IsIn } from 'class-validator';
import { $Enums } from '@prisma/client';

export class CreateInquiryDto {
    @IsString()
    first_name: string;

    @IsString()
    last_name: string;

    @IsEmail()
    email: string;

    @IsString()
    phone_number: string;

    @IsOptional()
    @IsDateString()
    wedding_date?: string;

    @IsOptional()
    @IsIn(['Exact', 'Approximate', 'Unknown'])
    date_state?: 'Exact' | 'Approximate' | 'Unknown';

    @IsOptional()
    @IsString()
    event_timeframe?: string;

    @IsOptional()
    @IsBoolean()
    allow_historical_date?: boolean;

    @IsEnum($Enums.inquiries_status)
    status: $Enums.inquiries_status;

    @IsOptional()
    @IsString()
    notes?: string;

    @IsOptional()
    @IsString()
    lead_source?: string;

    @IsOptional()
    @IsString()
    lead_source_details?: string;

    @IsOptional()
    @IsString()
    guest_count?: string;

    @IsOptional()
    @IsInt()
    selected_package_id?: number;

    @IsOptional()
    @IsInt()
    preferred_payment_schedule_template_id?: number | null;

    @IsOptional()
    @IsString()
    event_category?: string;
}
