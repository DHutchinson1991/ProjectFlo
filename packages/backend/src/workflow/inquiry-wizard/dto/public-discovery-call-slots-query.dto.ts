import { IsDateString } from 'class-validator';

export class PublicDiscoveryCallSlotsQueryDto {
    @IsDateString()
    date!: string;
}
