import {
    Controller,
    Get,
    Post,
    Put,
    Delete,
    Body,
    Param,
    ParseIntPipe,
    UseGuards,
    Headers,
    ValidationPipe,
    NotFoundException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ProjectsService } from './projects.service';
import { ProjectQueryService } from './project-query.service';
import { ProjectPackageSnapshotService } from './project-package-snapshot.service';
import { ProjectPackageCloneService } from './project-package-clone.service';
import { ScheduleDiffService } from '../../content/schedule/services';
import { CreateProjectDto, UpdateProjectDto } from './dto/projects.dto';
import { BookingBriefService } from './booking-brief.service';

@Controller('api/projects')
@UseGuards(AuthGuard('jwt'))
export class ProjectsController {
    constructor(
        private readonly projectsService: ProjectsService,
        private readonly projectQueryService: ProjectQueryService,
        private readonly snapshotService: ProjectPackageSnapshotService,
        private readonly cloneService: ProjectPackageCloneService,
        private readonly scheduleService: ScheduleDiffService,
        private readonly bookingBrief: BookingBriefService,
    ) { }

    @Get()
    async getAllProjects(@Headers('x-brand-context') brandId: string) {
        const brandIdNum = this.parseBrandId(brandId);
        return this.projectQueryService.getAllProjects(brandIdNum);
    }

    /** Save the booking copy, or replace it with the inquiry's current customer description. */
    @Post(':id/booking-brief')
    async saveBookingBrief(
        @Param('id', ParseIntPipe) id: number,
        @Body() body: { action?: string; source?: string },
        @Headers('x-brand-context') brandId?: string,
    ) {
        const parsedBrandId = brandId ? parseInt(brandId) : undefined;
        return this.bookingBrief.save(id, parsedBrandId, body);
    }

    @Get(':id')
    async getProjectById(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        return this.projectQueryService.getProjectById(id, brandIdNum);
    }

    @Post()
    async createProject(
        @Body(new ValidationPipe({ transform: true })) createProjectDto: CreateProjectDto,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        return this.projectsService.createProject(createProjectDto, brandIdNum);
    }

    @Put(':id')
    async updateProject(
        @Param('id', ParseIntPipe) id: number,
        @Body(new ValidationPipe({ transform: true })) updateProjectDto: UpdateProjectDto,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        return this.projectsService.updateProject(id, updateProjectDto, brandIdNum);
    }

    @Delete(':id')
    async deleteProject(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        return this.projectsService.deleteProject(id, brandIdNum);
    }

    /** DEV/TESTING: Revert a project back to its source inquiry. */
    @Post(':id/revert')
    async revertToInquiry(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        return this.projectsService.revertToInquiry(id, brandIdNum);
    }

    // ─── Project Package Snapshot Endpoints ───────────────────────────

    /** Get package snapshot summary (source package info + aggregate counts) */
    @Get(':id/package-snapshot')
    async getPackageSnapshot(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.snapshotService.getSnapshotSummary({ projectId: id });
    }

    /** Get all project event days with activities, crew slots, subjects, locations */
    @Get(':id/package-snapshot/event-days')
    async getPackageSnapshotEventDays(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.snapshotService.getEventDays({ projectId: id });
    }

    /** Get all project activities (across all event days) */
    @Get(':id/package-snapshot/activities')
    async getPackageSnapshotActivities(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.snapshotService.getActivities({ projectId: id });
    }

    /** Get all project crew slots */
    @Get(':id/package-snapshot/crew-slots')
    async getPackageSnapshotCrewSlots(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.snapshotService.getCrewSlots({ projectId: id });
    }

    /** Get all project subjects */
    @Get(':id/package-snapshot/subjects')
    async getPackageSnapshotSubjects(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.snapshotService.getSubjects({ projectId: id });
    }

    /** Get all project location slots */
    @Get(':id/package-snapshot/locations')
    async getPackageSnapshotLocations(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.snapshotService.getLocationSlots({ projectId: id });
    }

    /** Get all project films with scene schedules */
    @Get(':id/package-snapshot/films')
    async getPackageSnapshotFilms(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.snapshotService.getFilms({ projectId: id });
    }

    /** Get moments for a specific project activity */
    @Get(':id/package-snapshot/activities/:activityId/moments')
    async getPackageSnapshotActivityMoments(
        @Param('id', ParseIntPipe) id: number,
        @Param('activityId', ParseIntPipe) activityId: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.snapshotService.getActivityMoments({ projectId: id }, activityId);
    }

    // ─── Sync from Package ─────────────────────────────────────────

    /** Delete all instance schedule data for a project, then re-clone from its source package. */
    @Post(':id/schedule/sync-from-package')
    async syncProjectScheduleFromPackage(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.cloneService.syncProjectScheduleFromPackage(id);
    }

    // ─── Schedule Diff ─────────────────────────────────────────────

    /** Compare the project's instance schedule against its source package schedule */
    @Get(':id/schedule/diff')
    async getScheduleDiff(
        @Param('id', ParseIntPipe) id: number,
        @Headers('x-brand-context') brandId: string,
    ) {
        const brandIdNum = this.parseBrandId(brandId);
        await this.projectQueryService.assertProjectOwnedByBrand(id, brandIdNum);
        return this.scheduleService.getScheduleDiff({ project_id: id });
    }

    private parseBrandId(header: string): number {
        const brandIdNum = parseInt(header, 10);
        if (!brandIdNum) throw new NotFoundException('Brand ID is required');
        return brandIdNum;
    }
}
