import { InquiryWizardStage, Prisma, PrismaClient } from '@prisma/client';
import { createSeedLogger, SeedSummary, SeedType } from '../utils/seed-logger';
import {
    DEFAULT_TEMPLATE_QUESTIONS,
    DEFAULT_TEMPLATE_STEPS,
} from '../../src/workflow/inquiry-wizard/constants/default-template';

const logger = createSeedLogger(SeedType.MOONRISE);

/** Stable public URL: /inquiry-wizard/moonrise */
export const MOONRISE_INTAKE_SHARE_TOKEN = 'moonrise';

export async function seedMoonriseInquiryWizard(db: PrismaClient, brandId: number): Promise<SeedSummary> {
    const summary: SeedSummary = { created: 0, updated: 0, skipped: 0, total: 0 };

    const tokenOwner = await db.inquiry_wizard_templates.findUnique({
        where: { share_token: MOONRISE_INTAKE_SHARE_TOKEN },
    });
    if (
        tokenOwner
        && tokenOwner.brand_id === brandId
        && tokenOwner.is_active
        && tokenOwner.stage === InquiryWizardStage.INTAKE
    ) {
        summary.skipped += 1;
        summary.total += 1;
        logger.skipped('Inquiry wizard share token', MOONRISE_INTAKE_SHARE_TOKEN);
        return summary;
    }

    const active = await db.inquiry_wizard_templates.findFirst({
        where: { brand_id: brandId, is_active: true, stage: InquiryWizardStage.INTAKE },
        orderBy: { id: 'asc' },
    });

    if (active) {
        if (tokenOwner && tokenOwner.id !== active.id) {
            summary.skipped += 1;
            summary.total += 1;
            logger.skipped('Inquiry wizard share token', 'moonrise is already used by another template');
            return summary;
        }
        await db.inquiry_wizard_templates.update({
            where: { id: active.id },
            data: {
                share_token: MOONRISE_INTAKE_SHARE_TOKEN,
                status: 'live',
                published_at: active.published_at ?? new Date(),
            },
        });
        summary.updated += 1;
        summary.total += 1;
        logger.success(`Inquiry wizard share token set on template ${active.id}`);
        return summary;
    }

    await db.inquiry_wizard_templates.create({
        data: {
            brand_id: brandId,
            name: 'Sales Inquiry Wizard',
            description: 'Standard booking questionnaire for incoming sales inquiries.',
            is_active: true,
            status: 'live',
            version: '1.0',
            stage: InquiryWizardStage.INTAKE,
            published_at: new Date(),
            share_token: MOONRISE_INTAKE_SHARE_TOKEN,
            steps_config: DEFAULT_TEMPLATE_STEPS as Prisma.InputJsonValue,
            questions: {
                create: DEFAULT_TEMPLATE_QUESTIONS.map((question) => ({
                    order_index: question.order_index,
                    prompt: question.prompt,
                    field_type: question.field_type,
                    field_key: question.field_key,
                    required: question.required,
                    help_text: 'help_text' in question ? question.help_text : undefined,
                    category: question.category,
                    options: 'options' in question
                        ? (question.options as Prisma.InputJsonValue)
                        : undefined,
                })),
            },
        },
    });
    summary.created += 1;
    summary.total += 1;
    logger.created('Inquiry wizard', `/inquiry-wizard/${MOONRISE_INTAKE_SHARE_TOKEN}`);
    return summary;
}
