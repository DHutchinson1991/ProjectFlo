import { Controller, Get, Post, Patch, Delete, Body, Param, ParseIntPipe, UseGuards, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ScheduleInstanceService } from '../services/schedule-instance.service';
import { ScheduleInstanceResourceService } from '../services/schedule-instance-resource.service';
import {
  CreateProjectEventDayDto, UpdateProjectEventDayDto,
  CreateProjectActivityDto, UpdateProjectActivityDto, CreateProjectFilmDto,
  CreateInstanceActivityMomentDto, UpdateInstanceActivityMomentDto,
  PlaceWeddingFilmDto, RenameWeddingFilmDto,
} from '../dto';
import { WeddingFilmPlacementService } from '../services/wedding-film-placement.service';
import { MomentLifecycleService } from '../../coverage/moment-lifecycle.service';
import { CoverageMode } from '@prisma/client';
import { ScheduleSectionService } from '../services/schedule-section.service';
import { CreateScheduleSectionDto, UpdateScheduleSectionDto } from '../dto/schedule-section.dto';

@Controller('api/schedule')
@UseGuards(AuthGuard('jwt'))
export class ScheduleInstanceController {
  constructor(
    private readonly instanceService: ScheduleInstanceService,
    private readonly resourceService: ScheduleInstanceResourceService,
    private readonly weddingFilms: WeddingFilmPlacementService,
    private readonly moments: MomentLifecycleService,
    private readonly sections: ScheduleSectionService,
  ) {}

  @Get('inquiries/:inquiryId/event-days')
  getInquiryEventDays(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.instanceService.getInstanceEventDays({ inquiry_id: inquiryId });
  }

  @Get('inquiries/:inquiryId/missing-moments')
  previewInquiryMissingMoments(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.instanceService.previewMissingMoments({ inquiry_id: inquiryId });
  }

  @Post('inquiries/:inquiryId/missing-moments/apply')
  applyInquiryMissingMoments(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.instanceService.applyMissingMoments({ inquiry_id: inquiryId });
  }

  @Get('projects/:projectId/missing-moments')
  previewProjectMissingMoments(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.instanceService.previewMissingMoments({ project_id: projectId });
  }

  @Post('projects/:projectId/missing-moments/apply')
  applyProjectMissingMoments(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.instanceService.applyMissingMoments({ project_id: projectId });
  }

  @Post('inquiries/:inquiryId/event-days')
  createInquiryEventDay(@Param('inquiryId', ParseIntPipe) inquiryId: number, @Body(new ValidationPipe({ transform: true })) dto: CreateProjectEventDayDto) {
    return this.instanceService.createInstanceEventDay({ inquiry_id: inquiryId }, dto);
  }

  @Patch('inquiries/event-days/:eventDayId')
  updateInquiryEventDay(@Param('eventDayId', ParseIntPipe) eventDayId: number, @Body(new ValidationPipe({ transform: true })) dto: UpdateProjectEventDayDto) {
    return this.instanceService.updateProjectEventDay(eventDayId, dto);
  }

  @Delete('inquiries/event-days/:eventDayId')
  deleteInquiryEventDay(@Param('eventDayId', ParseIntPipe) eventDayId: number) {
    return this.instanceService.deleteProjectEventDay(eventDayId);
  }

  @Get('inquiries/:inquiryId/event-days/:eventDayId/sections')
  listInquirySections(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Param('eventDayId', ParseIntPipe) eventDayId: number,
  ) {
    return this.sections.listProjectSections(eventDayId, { inquiry_id: inquiryId });
  }

  @Post('inquiries/:inquiryId/event-days/:eventDayId/sections')
  createInquirySection(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Param('eventDayId', ParseIntPipe) eventDayId: number,
    @Body(new ValidationPipe({ transform: true })) dto: CreateScheduleSectionDto,
  ) {
    return this.sections.createProjectSection(eventDayId, { inquiry_id: inquiryId }, dto);
  }

  @Patch('inquiries/sections/:sectionId')
  updateInquirySection(
    @Param('sectionId', ParseIntPipe) sectionId: number,
    @Body(new ValidationPipe({ transform: true })) dto: UpdateScheduleSectionDto,
  ) {
    return this.sections.updateProjectSection(sectionId, dto);
  }

  @Delete('inquiries/sections/:sectionId')
  removeInquirySection(@Param('sectionId', ParseIntPipe) sectionId: number) {
    return this.sections.removeProjectSection(sectionId);
  }

  @Get('inquiries/:inquiryId/activities/:eventDayId')
  getInquiryActivities(@Param('inquiryId', ParseIntPipe) inquiryId: number, @Param('eventDayId', ParseIntPipe) eventDayId: number) {
    return this.instanceService.getInstanceActivities({ inquiry_id: inquiryId }, eventDayId);
  }

  @Get('inquiries/:inquiryId/activities')
  getInquiryAllActivities(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.instanceService.getInstanceAllActivities({ inquiry_id: inquiryId });
  }

  @Post('inquiries/:inquiryId/activities')
  createInquiryActivity(@Param('inquiryId', ParseIntPipe) inquiryId: number, @Body(new ValidationPipe({ transform: true })) dto: CreateProjectActivityDto) {
    return this.instanceService.createInstanceActivity({ inquiry_id: inquiryId }, dto);
  }

  @Patch('inquiries/activities/:activityId')
  updateInquiryActivity(@Param('activityId', ParseIntPipe) activityId: number, @Body(new ValidationPipe({ transform: true })) dto: UpdateProjectActivityDto) {
    return this.instanceService.updateProjectActivity(activityId, dto);
  }

  @Delete('inquiries/activities/:activityId')
  deleteInquiryActivity(@Param('activityId', ParseIntPipe) activityId: number) {
    return this.instanceService.deleteProjectActivity(activityId);
  }

  @Get('inquiries/:inquiryId/films')
  getInquiryFilms(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.resourceService.getInstanceFilms({ inquiry_id: inquiryId });
  }

  @Post('inquiries/:inquiryId/films')
  createInquiryFilm(@Param('inquiryId', ParseIntPipe) inquiryId: number, @Body(new ValidationPipe({ transform: true })) dto: CreateProjectFilmDto) {
    return this.resourceService.createInstanceFilm({ inquiry_id: inquiryId }, dto);
  }

  @Get('inquiries/:inquiryId/film-templates')
  listInquiryFilmTemplates(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.weddingFilms.listTemplates({ inquiryId });
  }

  @Post('inquiries/:inquiryId/films/place-booked')
  placeBookedInquiryFilms(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.weddingFilms.placeBooked({ inquiryId });
  }

  @Post('inquiries/:inquiryId/films/from-template')
  placeInquiryFilmTemplate(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Body(new ValidationPipe({ transform: true })) dto: PlaceWeddingFilmDto,
  ) {
    return this.weddingFilms.placeTemplate({ inquiryId }, dto.key, dto.camera_count);
  }

  @Patch('films/:projectFilmId/title')
  renameWeddingFilm(
    @Param('projectFilmId', ParseIntPipe) projectFilmId: number,
    @Body(new ValidationPipe({ transform: true })) dto: RenameWeddingFilmDto,
  ) {
    return this.weddingFilms.rename(projectFilmId, dto.title);
  }

  @Get('instance/activities/:activityId/moments')
  getInstanceActivityMoments(@Param('activityId', ParseIntPipe) activityId: number) {
    return this.instanceService.getInstanceActivityMoments(activityId);
  }

  @Post('projects/:projectId/activity-moments')
  createProjectActivityMoment(@Param('projectId', ParseIntPipe) projectId: number, @Body(new ValidationPipe({ transform: true })) dto: CreateInstanceActivityMomentDto) {
    return this.instanceService.createInstanceActivityMoment({ project_id: projectId }, dto);
  }

  @Post('inquiries/:inquiryId/activity-moments')
  createInquiryActivityMoment(@Param('inquiryId', ParseIntPipe) inquiryId: number, @Body(new ValidationPipe({ transform: true })) dto: CreateInstanceActivityMomentDto) {
    return this.instanceService.createInstanceActivityMoment({ inquiry_id: inquiryId }, dto);
  }

  @Patch('instance/moments/:momentId')
  updateInstanceActivityMoment(@Param('momentId', ParseIntPipe) momentId: number, @Body(new ValidationPipe({ transform: true })) dto: UpdateInstanceActivityMomentDto) {
    return this.instanceService.updateInstanceActivityMoment(momentId, dto);
  }

  @Get('instance/moments/:momentId/removal-preview')
  previewInstanceMomentRemoval(@Param('momentId', ParseIntPipe) momentId: number) {
    return this.moments.previewProjectMoment(momentId);
  }

  @Post('instance/moments/:momentId/remove')
  removeInstanceMoment(@Param('momentId', ParseIntPipe) momentId: number) {
    return this.moments.removeProjectMoment(momentId);
  }

  @Post('instance/moments/:momentId/restore')
  restoreInstanceMoment(@Param('momentId', ParseIntPipe) momentId: number) {
    return this.moments.restoreProjectMoment(momentId);
  }

  @Post('instance/activities/:activityId/coverage')
  setInstanceActivityCoverage(
    @Param('activityId', ParseIntPipe) activityId: number,
    @Body() body: { slots: string[] },
  ) {
    return this.moments.setProjectActivityCoverage(activityId, body.slots ?? []);
  }

  @Post('instance/moments/:momentId/coverage')
  setInstanceMomentCoverage(
    @Param('momentId', ParseIntPipe) momentId: number,
    @Body() body: { mode: CoverageMode; slots?: string[] },
  ) {
    return this.moments.setProjectMomentCoverage(momentId, body.mode, body.slots ?? []);
  }

  @Post('instance/film-moments/:momentId/relink')
  relinkInstanceFilmMoment(
    @Param('momentId', ParseIntPipe) momentId: number,
    @Body() body: { projectMomentId: number },
  ) {
    return this.moments.relinkProjectSceneMoment(momentId, body.projectMomentId);
  }

  @Delete('instance/moments/:momentId')
  deleteInstanceActivityMoment(@Param('momentId', ParseIntPipe) momentId: number) {
    return this.instanceService.deleteInstanceActivityMoment(momentId);
  }

  @Patch('instance/activities/:activityId/moments/reorder')
  reorderInstanceActivityMoments(@Param('activityId', ParseIntPipe) activityId: number, @Body(new ValidationPipe({ transform: true })) body: { moment_ids: number[] }) {
    return this.instanceService.reorderInstanceActivityMoments(activityId, body.moment_ids);
  }
}
