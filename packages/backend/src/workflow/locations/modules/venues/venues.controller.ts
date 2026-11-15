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
    ValidationPipe,
    UseGuards,
    UseInterceptors,
    UploadedFile,
    BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { mkdirSync, writeFileSync } from 'fs';
import { extname, join } from 'path';
import { AuthGuard } from '@nestjs/passport';
import { VenuesService } from './venues.service';
import { CreateLocationDto, UpdateLocationDto, VenuesQueryDto } from '../../dto';
import { BrandId } from '../../../../platform/auth/decorators/brand-id.decorator';

/**
 * Controller for managing venues/locations
 */
@Controller('api/locations')
@UseGuards(AuthGuard('jwt'))
export class VenuesController {
    constructor(private readonly venuesService: VenuesService) { }

    // ==================== VENUE/LOCATION MANAGEMENT ====================

    @Post()
    createVenue(@Body(ValidationPipe) createLocationDto: CreateLocationDto) {
        return this.venuesService.createVenue(createLocationDto);
    }

    @Get()
    findAllVenues(
        @BrandId() brandId: number,
        @Query(new ValidationPipe({ transform: true })) query: VenuesQueryDto,
    ) {
        return this.venuesService.findAllVenues(brandId, query);
    }

    @Get(':id')
    findVenueById(@Param('id', ParseIntPipe) id: number) {
        return this.venuesService.findVenueById(id);
    }

    @Post(':id/photo')
    @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: 5 * 1024 * 1024 } }))
    savePhoto(
        @Param('id', ParseIntPipe) id: number,
        @UploadedFile() file: { mimetype: string; buffer: Buffer; originalname: string } | undefined,
        @Body() body: { author?: string; permission?: string },
    ) {
        if (!file?.buffer || !/^image\/(jpeg|png|webp)$/.test(file.mimetype)) {
            throw new BadRequestException('Choose a JPEG, PNG, or WebP photograph.');
        }
        if (body.permission !== 'yes') throw new BadRequestException('Confirm permission to use this photograph.');
        const dir = join(process.cwd(), 'uploads', 'location-photos');
        mkdirSync(dir, { recursive: true });
        const filename = `location-${Date.now()}${extname(file.originalname).toLowerCase() || '.jpg'}`;
        writeFileSync(join(dir, filename), file.buffer);
        return this.venuesService.saveStudioPhoto(id, { filename }, body.author ?? 'Studio');
    }

    @Patch(':id')
    updateVenue(
        @Param('id', ParseIntPipe) id: number,
        @Body(ValidationPipe) updateLocationDto: UpdateLocationDto,
    ) {
        return this.venuesService.updateVenue(id, updateLocationDto);
    }

    @Delete(':id')
    removeVenue(@Param('id', ParseIntPipe) id: number) {
        return this.venuesService.removeVenue(id);
    }

    // ==================== SPACE MANAGEMENT ====================

    @Get(':locationId/spaces')
    getSpaces(@Param('locationId', ParseIntPipe) locationId: number) {
        return this.venuesService.getSpaces(locationId);
    }

    @Post(':locationId/spaces')
    createSpace(
        @Param('locationId', ParseIntPipe) locationId: number,
        @Body() body: { name: string; space_type?: string; capacity?: number; dimensions_length?: number; dimensions_width?: number; dimensions_height?: number; notes?: string },
    ) {
        return this.venuesService.createSpace(locationId, body);
    }

    @Patch('spaces/:spaceId')
    updateSpace(
        @Param('spaceId', ParseIntPipe) spaceId: number,
        @Body() body: { name?: string; space_type?: string; capacity?: number; notes?: string },
    ) {
        return this.venuesService.updateSpace(spaceId, body);
    }

    @Delete('spaces/:spaceId')
    removeSpace(@Param('spaceId', ParseIntPipe) spaceId: number) {
        return this.venuesService.removeSpace(spaceId);
    }
}
