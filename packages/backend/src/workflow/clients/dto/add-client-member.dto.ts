import { IsEmail, IsOptional, IsString } from 'class-validator';

export class AddClientMemberDto {
    @IsString()
    first_name: string;

    @IsString()
    last_name: string;

    @IsEmail()
    email: string;

    @IsOptional()
    @IsString()
    phone_number?: string;
}
