import { BadRequestException, Inject, Injectable, Logger, NotFoundException, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { CreateProposalDto, UpdateProposalDto } from '../dto/proposals.dto';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { InquiryTasksService } from '../../tasks/inquiry/services/inquiry-tasks.service';
import { ProposalContentGeneratorService } from './proposal-content-generator.service';
import { QuotesService } from '../../../finance/quotes/quotes.service';
import { ContractsService } from '../../../finance/contracts/contracts.service';
import { nextAgreementAction } from '../../../finance/contracts/agreement-selection';
import { InvoicesService } from '../../../finance/invoices/invoices.service';
import { InquiryWizardEstimateService } from '../../inquiry-wizard/services/inquiry-wizard-estimate.service';

const PROPOSAL_INCLUDE = {
    inquiry: {
        include: {
            contact: {
                select: { first_name: true, last_name: true, email: true, brand_id: true },
            },
            contracts: {
                orderBy: { id: 'desc' as const },
                take: 1,
                select: {
                    id: true,
                    status: true,
                    sent_at: true,
                    signed_date: true,
                    signers: {
                        select: { status: true, viewed_at: true, signed_at: true },
                        take: 1,
                    },
                },
            },
        },
    },
    project: { select: { id: true, project_name: true } },
    section_views: {
        select: { section_type: true, viewed_at: true, duration_seconds: true },
    },
    section_notes: {
        select: { section_type: true, note: true, created_at: true, updated_at: true },
    },
} as const;

@Injectable()
export class ProposalCrudService {
    private readonly logger = new Logger(ProposalCrudService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly contentGen: ProposalContentGeneratorService,
        private readonly inquiryTasksService: InquiryTasksService,
        private readonly quotesService: QuotesService,
        private readonly contractsService: ContractsService,
        private readonly invoicesService: InvoicesService,
        @Inject(forwardRef(() => InquiryWizardEstimateService))
        private readonly estimates: InquiryWizardEstimateService,
    ) {}

    async findAllByInquiry(inquiryId: number, brandId: number) {
        const inquiry = await this.prisma.inquiries.findFirst({
            where: { id: inquiryId, contact: { brand_id: brandId } },
        });
        if (!inquiry) throw new NotFoundException(`Inquiry with ID ${inquiryId} not found`);

        const proposals = await this.prisma.proposals.findMany({
            where: { inquiry_id: inquiryId },
            include: PROPOSAL_INCLUDE,
            orderBy: { created_at: 'desc' },
        });
        return Promise.all(proposals.map((proposal) => this.contentGen.rewriteLegacyHero(proposal, brandId)));
    }

    async findOne(id: number, inquiryId: number, brandId: number) {
        const inquiry = await this.prisma.inquiries.findFirst({
            where: { id: inquiryId, contact: { brand_id: brandId } },
        });
        if (!inquiry) throw new NotFoundException(`Inquiry with ID ${inquiryId} not found`);

        const proposal = await this.prisma.proposals.findFirst({
            where: { id, inquiry_id: inquiryId },
            include: PROPOSAL_INCLUDE,
        });
        if (!proposal) throw new NotFoundException(`Proposal with ID ${id} not found`);
        return this.contentGen.rewriteLegacyHero(proposal, brandId);
    }

    async create(inquiryId: number, createProposalDto: CreateProposalDto, brandId: number) {
        const inquiry = await this.prisma.inquiries.findFirst({
            where: { id: inquiryId, contact: { brand_id: brandId } },
            include: {
                contact: true,
                selected_package: { select: { id: true, name: true, currency: true } },
            },
        });
        if (!inquiry) throw new NotFoundException(`Inquiry with ID ${inquiryId} not found`);

        await this.ensureQuote(inquiryId, !!inquiry.selected_package);

        const content = await this.contentGen.generateProposalContent(inquiry, brandId);
        const title = this.contentGen.generateTitle(inquiry);

        const proposal = await this.prisma.proposals.create({
            data: {
                inquiry_id: inquiryId,
                title,
                content: content as Prisma.InputJsonValue,
                status: 'Draft',
                version: 1,
                share_token: randomUUID(),
            },
            include: PROPOSAL_INCLUDE,
        });

        await this.inquiryTasksService.autoCompleteByName(inquiryId, 'Create & Review Proposal');

        // Compose the first agreement only. A signed or sent contract stays as it is.
        try {
            const existing = await this.prisma.contracts.findMany({
                where: { inquiry_id: inquiryId },
                select: { id: true, status: true },
            });
            if (nextAgreementAction(existing).type !== 'compose') {
                this.logger.log(`Inquiry ${inquiryId} already has a contract — leaving it unchanged`);
            } else {
                const defaultTemplate = await this.prisma.contract_templates.findFirst({
                    where: { brand_id: brandId, is_default: true, is_active: true },
                });
                if (defaultTemplate) {
                    await this.contractsService.composeFromTemplate(inquiryId, brandId, {
                        template_id: defaultTemplate.id,
                    });
                    this.logger.log(`Auto-composed contract from template "${defaultTemplate.name}" for inquiry ${inquiryId}`);
                } else {
                    this.logger.warn(`No default contract template found for brand ${brandId} — skipping auto-contract`);
                }
            }
        } catch (err) {
            this.logger.error(`Failed to auto-compose contract for inquiry ${inquiryId}: ${err instanceof Error ? err.message : err}`);
        }

        // Auto-generate invoices from quote payment milestones
        try {
            await this.invoicesService.autoGenerateFromQuoteMilestones(inquiryId, brandId);
        } catch (err) {
            this.logger.error(`Failed to auto-generate invoices for inquiry ${inquiryId}: ${err instanceof Error ? err.message : err}`);
        }

        return proposal;
    }

    /**
     * A proposal needs a quote copied from the primary estimate.
     * When a package is selected and the estimate is still missing, build that draft first.
     */
    private async ensureQuote(inquiryId: number, hasPackage: boolean) {
        const existingEstimate = await this.prisma.estimates.findFirst({
            where: { inquiry_id: inquiryId },
            select: { id: true },
        });
        if (!existingEstimate && hasPackage) {
            await this.estimates.autoCreateDraftEstimate(inquiryId);
        }

        const primary = await this.prisma.estimates.findFirst({
            where: { inquiry_id: inquiryId, is_primary: true },
            select: { id: true },
        });
        if (!primary) {
            throw new BadRequestException('Add an estimate before creating a proposal.');
        }

        const quote = await this.quotesService.createFromEstimate(inquiryId);
        if (quote) return;

        const existingQuote = await this.prisma.quotes.findFirst({
            where: { inquiry_id: inquiryId },
            select: { id: true },
        });
        if (!existingQuote) {
            throw new BadRequestException('Add an estimate before creating a proposal.');
        }
    }

    async update(id: number, inquiryId: number, updateProposalDto: UpdateProposalDto, brandId: number) {
        await this.findOne(id, inquiryId, brandId);
        return this.prisma.proposals.update({
            where: { id },
            data: {
                ...updateProposalDto,
                content: updateProposalDto.content as Prisma.InputJsonValue,
                updated_at: new Date(),
            },
            include: PROPOSAL_INCLUDE,
        });
    }

    async remove(id: number, inquiryId: number, brandId: number) {
        await this.findOne(id, inquiryId, brandId);
        await this.prisma.proposals.delete({ where: { id } });
        return { message: 'Proposal deleted successfully' };
    }
}
