import { Module } from '@nestjs/common';
import { VenuesModule } from './modules/venues/venues.module';
import { FloorPlansModule } from './modules/floor-plans/floor-plans.module';
import { GeocodingService } from './geocoding.service';
import { PrismaModule } from '../../platform/prisma/prisma.module';
import { PlaceSearchService } from './venue-research/place-search.service';
import { VenueResearchService } from './venue-research/venue-research.service';

/**
 * Main Locations module that aggregates all location-related functionality
 * Includes venues, floor plans, and geocoding
 */
@Module({
    imports: [
        PrismaModule,
        VenuesModule,
        FloorPlansModule,
    ],
    providers: [GeocodingService, PlaceSearchService, VenueResearchService],
    exports: [GeocodingService, FloorPlansModule, VenueResearchService],
})
export class LocationsModule { }
