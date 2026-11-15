import { Body, Controller, Get, Headers, NotFoundException, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { InquiryColumnService } from './services/inquiry-column.service';

@Controller('api/inquiries')
@UseGuards(AuthGuard('jwt'))
export class InquiryColumnController {
    constructor(private readonly column: InquiryColumnService) {}

    @Get(':id/column')
    getColumn(@Param('id', ParseIntPipe) id: number, @Headers('x-brand-context') brandId: string) {
        return this.column.getBrief(id, this.brand(brandId));
    }

    @Post(':id/location-research')
    refresh(@Param('id', ParseIntPipe) id: number, @Headers('x-brand-context') brandId: string) {
        return this.column.refresh(id, this.brand(brandId));
    }

    @Post(':id/location-choice')
    choose(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
        @Body() body: { role?: 'ceremony' | 'reception'; locationId?: number; osmId?: string },
    ) {
        const role = body.role === 'reception' ? 'reception' : 'ceremony';
        return this.column.choose(id, this.brand(brandId), role, { locationId: body.locationId, osmId: body.osmId });
    }

    @Post(':id/location-confirm')
    confirm(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
        @Body() body: { role?: 'ceremony' | 'reception' },
    ) {
        const role = body.role === 'reception' ? 'reception' : 'ceremony';
        return this.column.confirm(id, this.brand(brandId), role);
    }

    @Put(':id/snapshot')
    saveSnapshot(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
        @Body() body: { text?: string },
    ) {
        return this.column.saveSnapshot(id, this.brand(brandId), body.text ?? '');
    }

    @Post(':id/snapshot/restore')
    restoreSnapshot(@Param('id', ParseIntPipe) id: number, @Headers('x-brand-context') brandId: string) {
        return this.column.restoreSnapshot(id, this.brand(brandId));
    }

    private brand(brandId: string): number {
        const parsed = parseInt(brandId, 10);
        if (!parsed) throw new NotFoundException('Brand ID is required');
        return parsed;
    }
}
