import { HttpException, Controller, Get, Post, Patch, Body, Param, Query, ParseIntPipe, ValidationPipe, Req } from '@nestjs/common';
import { Request } from 'express';
import { InquiryWizardTemplateService } from './services/inquiry-wizard-template.service';
import { InquiryWizardSubmissionService } from './services/inquiry-wizard-submission.service';
import { CalendarDiscoveryService } from '../calendar/services/calendar-discovery.service';
import { PublicSubmissionDto } from './dto/public-submission.dto';
import { UpdateSubmissionResponsesDto } from './dto/update-submission-responses.dto';
import { PublicDiscoveryCallSlotsQueryDto } from './dto/public-discovery-call-slots-query.dto';
import { publicSubmitAllowed } from './services/public-submit-limit';

@Controller('api/inquiry-wizard/share')
export class PublicInquiryWizardController {
    constructor(
        private readonly templateService: InquiryWizardTemplateService,
        private readonly submissionService: InquiryWizardSubmissionService,
        private readonly calendarDiscoveryService: CalendarDiscoveryService,
    ) {}

    @Get(':token/discovery-call-slots')
    async getDiscoveryCallSlots(
        @Param('token') token: string,
        @Query(new ValidationPipe({ transform: true })) query: PublicDiscoveryCallSlotsQueryDto,
    ) {
        const template = await this.templateService.findByShareToken(token);
        const result = await this.calendarDiscoveryService.getDiscoveryCallSlots(template.brand_id, query.date);
        return {
            date: result.date,
            duration_minutes: result.duration_minutes,
            unavailable_reason: result.unavailable_reason,
            slots: (result.slots ?? []).map((slot) => ({ time: slot.time, available: slot.available })),
        };
    }

    @Get(':token')
    async getByShareToken(@Param('token') token: string) {
        return this.templateService.findByShareToken(token);
    }

    @Post(':token/submit')
    async submit(
        @Param('token') token: string,
        @Body(new ValidationPipe({ transform: true })) dto: PublicSubmissionDto,
        @Req() req: Request,
    ) {
        const address = req.ip || req.socket?.remoteAddress || 'unknown';
        if (!publicSubmitAllowed(address)) {
            throw new HttpException('Please wait a moment and try again.', 429);
        }
        try {
            return await this.submissionService.createPublicSubmission(token, dto);
        } catch (error) {
            if (error instanceof HttpException) {
                const body = error.getResponse();
                const code = typeof body === 'object' && body !== null && 'code' in body
                    ? String((body as { code?: unknown }).code ?? '')
                    : '';
                if (code.startsWith('ACCOUNT_')) {
                    throw new HttpException('We could not complete that submission. Please try again.', 400);
                }
            }
            throw error;
        }
    }

    @Patch('submission/:submissionId/responses')
    async updateResponses(
        @Param('submissionId', ParseIntPipe) submissionId: number,
        @Body(new ValidationPipe({ transform: true })) dto: UpdateSubmissionResponsesDto,
    ) {
        return this.submissionService.updateSubmissionResponses(submissionId, dto.responses);
    }
}
