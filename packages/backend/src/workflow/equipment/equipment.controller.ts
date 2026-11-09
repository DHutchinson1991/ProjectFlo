import {
    Controller,
    Get,
    Post,
    Body,
    Patch,
    Param,
    Delete,
    ParseIntPipe,
    Query,
    HttpCode,
    HttpStatus,
    ParseEnumPipe,
    ValidationPipe,
    Headers,
    UseGuards,
    BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { EquipmentService } from './equipment.service';
import { EquipmentQueryService } from './equipment-query.service';
import { EquipmentAvailabilityService } from './equipment-availability.service';
import { EquipmentOpsService } from './equipment-ops.service';
import { CreateEquipmentRentalDto } from './dto/create-equipment-rental.dto';
import { UpdateEquipmentRentalDto } from './dto/update-equipment-rental.dto';
import { CreateEquipmentMaintenanceDto } from './dto/create-equipment-maintenance.dto';
import { UpdateEquipmentMaintenanceDto } from './dto/update-equipment-maintenance.dto';
import { CreateEquipmentDto } from './dto/create-equipment.dto';
import { UpdateEquipmentDto } from './dto/update-equipment.dto';
import { CreateEquipmentAvailabilityDto } from './dto/create-equipment-availability.dto';
import { UpdateEquipmentAvailabilityDto } from './dto/update-equipment-availability.dto';
import { EquipmentAvailabilityQueryDto } from './dto/equipment-availability-query.dto';
import { EquipmentFiltersQueryDto } from './dto/equipment-filters-query.dto';
import { EquipmentAvailableQueryDto } from './dto/equipment-available-query.dto';
import { EquipmentCategory, EquipmentType, EquipmentCondition, EquipmentAvailability } from '@prisma/client';

@Controller('api/equipment')
@UseGuards(AuthGuard('jwt'))
export class EquipmentController {
    constructor(
        private readonly equipmentService: EquipmentService,
        private readonly equipmentQueryService: EquipmentQueryService,
        private readonly equipmentAvailabilityService: EquipmentAvailabilityService,
        private readonly equipmentOpsService: EquipmentOpsService,
    ) { }

    private parseBrandId(brandId?: string) {
        return brandId ? parseInt(brandId, 10) : undefined;
    }

    @Post()
    create(
        @Body(new ValidationPipe({ transform: true })) createEquipmentDto: CreateEquipmentDto,
        @Headers('x-brand-context') brandId?: string,
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentService.create(createEquipmentDto, parsedBrandId);
    }

    @Get()
    findAll(
        @Query(new ValidationPipe({ transform: true })) query: EquipmentFiltersQueryDto,
        @Headers('x-brand-context') brandIdHeader?: string,
    ) {
        const brandId = brandIdHeader ? parseInt(brandIdHeader) : undefined;
        return this.equipmentService.findAll({ brandId, ...query });
    }

    @Get('available')
    findAvailable(
        @Query(new ValidationPipe({ transform: true })) query: EquipmentAvailableQueryDto,
        @Headers('x-brand-context') brandId?: string
    ) {
        const { startDate, endDate } = query;
        if (!startDate || !endDate) {
            throw new BadRequestException('Start date and end date are required for availability check');
        }
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentQueryService.findAvailable(new Date(startDate), new Date(endDate), parsedBrandId);
    }

    @Get('category/:category')
    findByCategory(
        @Param('category', new ParseEnumPipe(EquipmentCategory)) category: EquipmentCategory,
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentQueryService.findByCategory(category, parsedBrandId);
    }

    @Get('grouped')
    findGroupedByCategory(@Headers('x-brand-context') brandId?: string) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentQueryService.findGroupedByCategory(parsedBrandId);
    }

    @Get('availability/calendar')
    getAvailabilityCalendar(
        @Query(new ValidationPipe({ transform: true })) queryDto: EquipmentAvailabilityQueryDto,
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentAvailabilityService.getAvailabilityCalendar(queryDto);
    }

    @Get('unmanned/:brandId')
    findUnmannedEquipment(
        @Param('brandId', ParseIntPipe) brandId: number,
        @Headers('x-brand-context') brandIdHeader?: string
    ) {
        const parsedBrandId = brandIdHeader ? parseInt(brandIdHeader) : brandId;
        return this.equipmentQueryService.findUnmannedEquipment(parsedBrandId);
    }

    @Get('rentals')
    listRentals(
        @Query('status') status?: string,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.listRentals(this.parseBrandId(brandId), undefined, status);
    }

    @Post('rentals')
    createRental(
        @Body(new ValidationPipe({ transform: true })) dto: CreateEquipmentRentalDto,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.createRental(dto, this.parseBrandId(brandId));
    }

    @Get('rentals/:id')
    getRental(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.getRental(id, this.parseBrandId(brandId));
    }

    @Patch('rentals/:id')
    updateRental(
        @Param('id', ParseIntPipe) id: number,
        @Body(new ValidationPipe({ transform: true })) dto: UpdateEquipmentRentalDto,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.updateRental(id, dto, this.parseBrandId(brandId));
    }

    @Patch('rentals/:id/return')
    returnRental(
        @Param('id', ParseIntPipe) id: number,
        @Body() body: { deposit_returned?: boolean },
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.returnRental(id, body?.deposit_returned !== false, this.parseBrandId(brandId));
    }

    @Delete('rentals/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    deleteRental(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.deleteRental(id, this.parseBrandId(brandId));
    }

    @Get('maintenance/due')
    listDueMaintenance(@Headers('x-brand-context') brandId?: string) {
        return this.equipmentOpsService.listDueMaintenance(this.parseBrandId(brandId));
    }

    @Get('maintenance')
    listMaintenance(
        @Query('status') status?: string,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.listMaintenance(this.parseBrandId(brandId), undefined, status);
    }

    @Post('maintenance')
    createMaintenance(
        @Body(new ValidationPipe({ transform: true })) dto: CreateEquipmentMaintenanceDto,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.createMaintenance(dto, this.parseBrandId(brandId));
    }

    @Get('maintenance/:id')
    getMaintenance(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.getMaintenance(id, this.parseBrandId(brandId));
    }

    @Patch('maintenance/:id')
    updateMaintenance(
        @Param('id', ParseIntPipe) id: number,
        @Body(new ValidationPipe({ transform: true })) dto: UpdateEquipmentMaintenanceDto,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.updateMaintenance(id, dto, this.parseBrandId(brandId));
    }

    @Patch('maintenance/:id/complete')
    completeMaintenance(
        @Param('id', ParseIntPipe) id: number,
        @Body() body: { notes?: string },
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.completeMaintenance(id, body?.notes, this.parseBrandId(brandId));
    }

    @Delete('maintenance/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    deleteMaintenance(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.deleteMaintenance(id, this.parseBrandId(brandId));
    }

    @Get(':id/rentals')
    listEquipmentRentals(
        @Param('id', ParseIntPipe) equipmentId: number,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.listRentals(this.parseBrandId(brandId), equipmentId);
    }

    @Get(':id/maintenance')
    listEquipmentMaintenance(
        @Param('id', ParseIntPipe) equipmentId: number,
        @Headers('x-brand-context') brandId?: string,
    ) {
        return this.equipmentOpsService.listMaintenance(this.parseBrandId(brandId), equipmentId);
    }

    @Get(':id')
    findOne(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentService.findOne(id, parsedBrandId);
    }

    @Patch(':id')
    update(
        @Param('id', ParseIntPipe) id: number,
        @Body(new ValidationPipe({ transform: true })) updateEquipmentDto: UpdateEquipmentDto,
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentService.update(id, updateEquipmentDto, parsedBrandId);
    }

    @Patch(':id/availability')
    updateAvailability(
        @Param('id', ParseIntPipe) id: number,
        @Body(new ValidationPipe({ transform: true })) updateData: { status: EquipmentAvailability },
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentService.updateAvailability(id, updateData.status, parsedBrandId);
    }

    @Patch(':id/unmanned')
    setUnmannedStatus(
        @Param('id', ParseIntPipe) id: number,
        @Body(new ValidationPipe({ transform: true })) body: { isUnmanned: boolean },
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentService.setUnmannedStatus(id, body.isUnmanned, parsedBrandId);
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    remove(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentService.remove(id, parsedBrandId);
    }

    @Get(':id/availability')
    getEquipmentAvailability(
        @Param('id', ParseIntPipe) equipmentId: number,
        @Query(new ValidationPipe({ transform: true })) queryDto: EquipmentAvailabilityQueryDto,
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentAvailabilityService.getEquipmentAvailability(equipmentId, queryDto);
    }

    @Post(':id/availability')
    createAvailabilitySlot(
        @Param('id', ParseIntPipe) equipmentId: number,
        @Body(new ValidationPipe({ transform: true })) createDto: CreateEquipmentAvailabilityDto,
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentAvailabilityService.createAvailabilitySlot(equipmentId, createDto);
    }

    @Patch('availability/:availabilityId')
    updateAvailabilitySlot(
        @Param('availabilityId', ParseIntPipe) availabilityId: number,
        @Body(new ValidationPipe({ transform: true })) updateDto: UpdateEquipmentAvailabilityDto,
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentAvailabilityService.updateAvailabilitySlot(availabilityId, updateDto);
    }

    @Delete('availability/:availabilityId')
    @HttpCode(HttpStatus.NO_CONTENT)
    removeAvailabilitySlot(
        @Param('availabilityId', ParseIntPipe) availabilityId: number,
        @Headers('x-brand-context') brandId?: string
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.equipmentAvailabilityService.removeAvailabilitySlot(availabilityId);
    }
}
