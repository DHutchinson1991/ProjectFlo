import { IsString, IsEmail, IsOptional, IsDateString, IsEnum, IsInt, IsIn } from 'class-validator';
import { $Enums } from '@prisma/client';

export class UpdateInquiryDto {
    @IsOptional()
    @IsString()
    first_name?: string;

    @IsOptional()
    @IsString()
    last_name?: string;

    @IsOptional()
    @IsEmail()
    email?: string;

    @IsOptional()
    @IsString()
    phone_number?: string;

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
    @IsEnum($Enums.inquiries_status)
    status?: $Enums.inquiries_status;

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
    selected_package_id?: number | null;

    @IsOptional()
    @IsInt()
    preferred_payment_schedule_template_id?: number | null;

    @IsOptional()
    @IsString()
    event_category?: string | null;
}
