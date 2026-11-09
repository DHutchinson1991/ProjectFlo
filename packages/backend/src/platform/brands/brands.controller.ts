import {
    Controller,
    Get,
    Post,
    Body,
    Patch,
    Put,
    Param,
    Delete,
    ParseIntPipe,
    Query,
    Request,
    UseGuards,
    ValidationPipe,
    NotFoundException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { BrandsService } from './brands.service';
import { CreateBrandDto } from './dto/create-brand.dto';
import { UpdateBrandDto } from './dto/update-brand.dto';
import { CreateBrandSettingDto } from './dto/create-brand-setting.dto';
import { UpdateBrandSettingDto } from './dto/update-brand-setting.dto';
import { AddUserToBrandDto } from './dto/add-user-to-brand.dto';
import { UpsertMeetingSettingsDto } from './dto/upsert-meeting-settings.dto';
import { UpsertWelcomeSettingsDto } from './dto/upsert-welcome-settings.dto';
import { BrandSettingsQueryDto } from './dto/brand-settings-query.dto';
import { RequirePermissions } from '../auth/permissions';
import { InviteService } from '../auth/invite.service';
import { CreateInviteDto } from '../auth/dto/invite.dto';
import { AuditService } from '../audit/audit.service';

type Actor = { user?: { id: number } };
@Controller('api/brands')
@UseGuards(AuthGuard('jwt'))
export class BrandsController {
    constructor(
        private readonly brandsService: BrandsService,
        private readonly invites: InviteService,
        private readonly audit: AuditService,
    ) { }

    @Post()
    create(@Body(new ValidationPipe({ transform: true })) createBrandDto: CreateBrandDto) {
        return this.brandsService.create(createBrandDto);
    }

    @Get()
    findAll() {
        return this.brandsService.findAll();
    }

    @Get(':id')
    findOne(@Param('id', ParseIntPipe) id: number) {
        return this.brandsService.findOne(id);
    }

    @Get(':brandId/audit')
    @RequirePermissions('manage_brand')
    auditLog(@Param('brandId', ParseIntPipe) brandId: number) {
        return this.audit.recent(brandId);
    }

    @Patch(':id')
    @RequirePermissions('manage_brand')
    async update(
        @Param('id', ParseIntPipe) id: number,
        @Body(new ValidationPipe({ transform: true })) updateBrandDto: UpdateBrandDto,
        @Request() req: Actor,
    ) {
        const saved = await this.brandsService.update(id, updateBrandDto);
        await this.audit.record(req.user?.id, 'brand.updated', { brand_id: id });
        return saved;
    }

    @Delete(':id')
    @RequirePermissions('manage_brand')
    remove(@Param('id', ParseIntPipe) id: number) {
        return this.brandsService.remove(id);
    }

    // User-Brand relationship endpoints
    @Post(':brandId/invites')
    @RequirePermissions('manage_users')
    async invite(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Body(new ValidationPipe({ transform: true })) dto: CreateInviteDto,
        @Request() req: Actor,
    ) {
        const invited = await this.invites.create(brandId, dto);
        await this.audit.record(req.user?.id, 'membership.invited', { brand_id: brandId, email: dto.email });
        return invited;
    }

    @Post(':brandId/users/:userId')
    @RequirePermissions('manage_users')
    async addUserToBrand(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Param('userId', ParseIntPipe) userId: number,
        @Body(new ValidationPipe({ transform: true })) addUserDto: AddUserToBrandDto,
        @Request() req: Actor,
    ) {
        const saved = await this.brandsService.addUserToBrand(brandId, userId, addUserDto);
        await this.audit.record(req.user?.id, 'membership.added', { brand_id: brandId, crew_id: userId });
        return saved;
    }

    @Get('users/:userId/brands')
    getUserBrands(@Param('userId', ParseIntPipe) userId: number) {
        return this.brandsService.getUserBrands(userId);
    }

    @Delete(':brandId/users/:userId')
    @RequirePermissions('manage_users')
    async removeUserFromBrand(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Param('userId', ParseIntPipe) userId: number,
        @Request() req: Actor,
    ) {
        const saved = await this.brandsService.removeUserFromBrand(brandId, userId);
        await this.audit.record(req.user?.id, 'membership.removed', { brand_id: brandId, crew_id: userId });
        return saved;
    }

    // Brand Settings endpoints
    @Post(':brandId/settings')
    @RequirePermissions('manage_settings')
    async createSetting(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Body(new ValidationPipe({ transform: true })) createSettingDto: CreateBrandSettingDto,
        @Request() req: Actor,
    ) {
        const saved = await this.brandsService.createSetting(brandId, createSettingDto);
        await this.audit.record(req.user?.id, 'brand_settings.created', { brand_id: brandId, key: createSettingDto.key });
        return saved;
    }

    @Get(':brandId/settings')
    @RequirePermissions('manage_settings')
    getSettings(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Query(new ValidationPipe({ transform: true })) query: BrandSettingsQueryDto,
    ) {
        return this.brandsService.getSettings(brandId, query.category);
    }

    @Get(':brandId/settings/:key')
    @RequirePermissions('manage_settings')
    async getSetting(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Param('key') key: string,
    ) {
        try {
            return await this.brandsService.getSetting(brandId, key);
        } catch (e) {
            if (e instanceof NotFoundException) return null;
            throw e;
        }
    }

    @Patch(':brandId/settings/:key')
    @RequirePermissions('manage_settings')
    async updateSetting(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Param('key') key: string,
        @Body(new ValidationPipe({ transform: true })) updateSettingDto: UpdateBrandSettingDto,
        @Request() req: Actor,
    ) {
        const saved = await this.brandsService.updateSetting(brandId, key, updateSettingDto);
        await this.audit.record(req.user?.id, 'brand_settings.updated', { brand_id: brandId, key });
        return saved;
    }

    @Delete(':brandId/settings/:key')
    @RequirePermissions('manage_settings')
    async deleteSetting(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Param('key') key: string,
        @Request() req: Actor,
    ) {
        const saved = await this.brandsService.deleteSetting(brandId, key);
        await this.audit.record(req.user?.id, 'brand_settings.deleted', { brand_id: brandId, key });
        return saved;
    }

    // Meeting Settings (batch get/save)
    @Get(':brandId/meeting-settings')
    @RequirePermissions('manage_settings')
    getMeetingSettings(@Param('brandId', ParseIntPipe) brandId: number) {
        return this.brandsService.getMeetingSettings(brandId);
    }

    @Put(':brandId/meeting-settings')
    @RequirePermissions('manage_settings')
    async upsertMeetingSettings(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Body(new ValidationPipe({ transform: true })) dto: UpsertMeetingSettingsDto,
        @Request() req: Actor,
    ) {
        const saved = await this.brandsService.upsertMeetingSettings(brandId, dto);
        await this.audit.record(req.user?.id, 'meeting_settings.updated', { brand_id: brandId });
        return saved;
    }

    // Welcome Page Settings (batch get/save)
    @Get(':brandId/welcome-settings')
    @RequirePermissions('manage_settings')
    getWelcomeSettings(@Param('brandId', ParseIntPipe) brandId: number) {
        return this.brandsService.getWelcomeSettings(brandId);
    }

    @Put(':brandId/welcome-settings')
    @RequirePermissions('manage_settings')
    async upsertWelcomeSettings(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Body(new ValidationPipe({ transform: true })) dto: UpsertWelcomeSettingsDto,
        @Request() req: Actor,
    ) {
        const saved = await this.brandsService.upsertWelcomeSettings(brandId, dto);
        await this.audit.record(req.user?.id, 'welcome_settings.updated', { brand_id: brandId });
        return saved;
    }

    // Brand context endpoints
    @Get(':brandId/context/users/:userId')
    getBrandContext(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Param('userId', ParseIntPipe) userId: number,
    ) {
        return this.brandsService.getBrandContext(userId, brandId);
    }

    @Post(':brandId/context/users/:userId/switch')
    switchBrandContext(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Param('userId', ParseIntPipe) userId: number,
    ) {
        return this.brandsService.switchBrandContext(userId, brandId);
    }
}
