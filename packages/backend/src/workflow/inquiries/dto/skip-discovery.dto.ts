import { IsString, MinLength } from 'class-validator';

export class SkipDiscoveryDto {
    @IsString()
    @MinLength(1, { message: 'A reason is required to skip discovery' })
    reason!: string;
}
