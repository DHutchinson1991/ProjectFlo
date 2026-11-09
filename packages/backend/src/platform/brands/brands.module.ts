import { Module } from '@nestjs/common';
import { PrismaModule } from '../../platform/prisma/prisma.module';
import { DayBlueprintsModule } from '../../content/day-blueprints/day-blueprints.module';
import { BrandsService } from './brands.service';
import { BrandsController } from './brands.controller';
import { StudioSummaryController } from './studio-summary.controller';
import { StudioSummaryService } from './studio-summary.service';
import { BrandProvisioningService } from './brand-provisioning.service';
import { BrandMembershipsService } from './services/brand-memberships.service';
import { BrandSettingsService } from './services/brand-settings.service';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
    imports: [PrismaModule, DayBlueprintsModule, AuthModule, AuditModule, NotificationsModule],
    controllers: [BrandsController, StudioSummaryController],
    providers: [
        BrandsService,
        BrandProvisioningService,
        BrandMembershipsService,
        BrandSettingsService,
        StudioSummaryService,
    ],
    exports: [BrandsService, BrandSettingsService],
})
export class BrandsModule { }
