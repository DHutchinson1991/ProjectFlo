import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { randomUUID } from 'crypto';
import { coupleLabel, readPartnerFromSubmissions } from '../../clients/couple-name';
import { isStoredMrAndMrsTitle, resolveHeroTitle } from './proposal-hero';

/** The name in "Dear …". A partner makes it a couple. Otherwise the contact's full name. */
export function proposalAddressee(
    firstName: string,
    lastName: string,
    partnerName?: string | null,
): string {
    const label = coupleLabel(firstName, lastName, partnerName);
    return label === 'Client' ? '' : label;
}

export function generateIntroMessageFromTemplate(eventType: string, addressee: string): string {
    const name = addressee.trim() || 'there';
    switch (eventType.toLowerCase()) {
        case 'wedding':
            return `Dear ${name},|Thank you for considering us to capture your wedding day. We're truly honoured and excited to be part of this incredible chapter in your love story — and we can't wait to bring your vision to life.`;
        case 'birthday':
            return `Dear ${name},|We're thrilled to help make your birthday celebration one to remember. Every special moment deserves to be captured beautifully, and we'd love to do exactly that for you.`;
        case 'corporate':
            return `Dear ${name},|Thank you for considering us for your corporate event. We understand the importance of professional, polished content and we're ready to deliver exactly that.`;
        case 'anniversary':
            return `Dear ${name},|Congratulations on this wonderful milestone. We'd love to help you celebrate and capture the magic of your anniversary in a way you'll treasure forever.`;
        default:
            return `Dear ${name},|Thank you for choosing us for your upcoming ${eventType.toLowerCase()}. We can't wait to create something truly memorable for you.`;
    }
}

interface ProposalDefaults {
    introMessageTemplate?: string;
    heroTitleTemplate?: string;
    heroSubtitleTemplate?: string;
    heroBackgroundUrl?: string;
    sections?: Array<{ type: string; enabled?: boolean }>;
    termsText?: string;
    theme?: string;
    tagline?: string;
    aboutText?: string;
    socialLinks?: unknown;
    contactDisplay?: unknown;
    showFooter?: boolean;
    footerText?: string;
}

export interface ProposalInquiryInput {
    id: number;
    wedding_date?: Date | null;
    selected_package_id?: number | null;
    contact?: { first_name?: string | null; last_name?: string | null; email?: string } | null;
    event_type?: { name?: string } | null;
}

@Injectable()
export class ProposalContentGeneratorService {
    constructor(private readonly prisma: PrismaService) {}

    generateTitle(inquiry: ProposalInquiryInput): string {
        const firstName = inquiry.contact?.first_name || '';
        const lastName = inquiry.contact?.last_name || '';
        const eventType = inquiry.event_type?.name || 'Event';
        return `${eventType} Proposal – ${firstName} ${lastName}`.trim();
    }

    async generateProposalContent(inquiry: ProposalInquiryInput, brandId: number): Promise<Record<string, unknown>> {
        let defaults: ProposalDefaults = {};
        try {
            const setting = await this.prisma.brand_settings.findUnique({
                where: { brand_id_key: { brand_id: brandId, key: 'proposal_defaults' } },
            });
            if (setting?.value) {
                defaults = JSON.parse(setting.value as string);
            }
        } catch { /* use empty defaults */ }

        const contact = inquiry.contact;
        const eventTypeName = inquiry.event_type?.name || 'Event';
        const firstName = contact?.first_name || '';
        const lastName = contact?.last_name || '';
        const eventDate = inquiry.wedding_date;
        const clientName = await this.clientName(inquiry.id, firstName, lastName);

        const heroTitle = this.generateHeroTitle(eventTypeName, firstName, lastName, clientName, defaults);
        const introMessage = this.generateIntroMessage(eventTypeName, clientName || `${firstName} ${lastName}`.trim(), defaults);
        const sections = this.buildSectionsFromDefaults(defaults, inquiry, heroTitle, introMessage, eventDate ?? null);

        return {
            theme: defaults.theme || 'cinematic-dark',
            meta: {
                branding: {
                    tagline: defaults.tagline,
                    aboutText: defaults.aboutText,
                    socialLinks: defaults.socialLinks,
                    contactDisplay: defaults.contactDisplay,
                    showFooter: defaults.showFooter !== false,
                    footerText: defaults.footerText || '',
                },
            },
            sections,
        };
    }

    /**
     * A stored hero that is still `Mr & Mrs {lastName}` is rewritten from the brand template.
     * Any other saved title is left as it is.
     */
    async rewriteLegacyHero<T extends {
        id: number;
        content: Prisma.JsonValue;
        inquiry_id: number;
        inquiry?: { contact?: { first_name?: string | null; last_name?: string | null } | null } | null;
    }>(proposal: T, brandId: number): Promise<T> {
        const content = proposal.content;
        if (!content || typeof content !== 'object' || Array.isArray(content)) return proposal;
        const sections = (content as { sections?: unknown }).sections;
        if (!Array.isArray(sections)) return proposal;

        const lastName = proposal.inquiry?.contact?.last_name || '';
        const hero = sections.find((section): section is { type?: string; data?: { title?: string } } => {
            if (!section || typeof section !== 'object') return false;
            const row = section as { type?: string; data?: { title?: string } };
            return row.type === 'hero' && typeof row.data?.title === 'string' && isStoredMrAndMrsTitle(row.data.title, lastName);
        });
        if (!hero?.data) return proposal;

        const firstName = proposal.inquiry?.contact?.first_name || '';
        const clientName = await this.clientName(proposal.inquiry_id, firstName, lastName);
        const defaults = await this.loadDefaults(brandId);
        const next = this.generateHeroTitle('Wedding', firstName, lastName, clientName, defaults);
        if (next === hero.data.title) return proposal;

        hero.data.title = next;
        await this.prisma.proposals.update({
            where: { id: proposal.id },
            data: { content: content as Prisma.InputJsonValue },
        });
        return { ...proposal, content: content as Prisma.JsonValue };
    }

    private async clientName(inquiryId: number, firstName: string, lastName: string): Promise<string> {
        const submissions = await this.prisma.inquiry_wizard_submissions.findMany({
            where: { inquiry_id: inquiryId },
            orderBy: { submitted_at: 'asc' },
            select: { responses: true },
        });
        return coupleLabel(firstName, lastName, readPartnerFromSubmissions(submissions));
    }

    private async loadDefaults(brandId: number): Promise<ProposalDefaults> {
        try {
            const setting = await this.prisma.brand_settings.findUnique({
                where: { brand_id_key: { brand_id: brandId, key: 'proposal_defaults' } },
            });
            if (setting?.value) return JSON.parse(setting.value as string) as ProposalDefaults;
        } catch { /* use empty defaults */ }
        return {};
    }

    private generateHeroTitle(
        eventType: string,
        firstName: string,
        lastName: string,
        clientName: string,
        defaults: ProposalDefaults,
    ): string {
        return resolveHeroTitle(eventType, firstName, lastName, clientName, defaults.heroTitleTemplate);
    }

    private generateIntroMessage(eventType: string, addressee: string, defaults: ProposalDefaults): string {
        const template = defaults.introMessageTemplate;
        if (template) {
            return this.resolveTemplate(template, { first_name: addressee, last_name: '', event_type: eventType });
        }
        return generateIntroMessageFromTemplate(eventType, addressee);
    }

    private resolveTemplate(template: string, vars: Record<string, string>): string {
        return template.replace(/\{(\w+)\}/g, (_, key) => vars[key] || `{${key}}`);
    }

    private buildSectionsFromDefaults(defaults: ProposalDefaults, inquiry: ProposalInquiryInput, heroTitle: string, introMessage: string, eventDate: Date | null): Record<string, unknown>[] {
        const enabledSections = (defaults.sections || []).filter(s => s.enabled);
        if (enabledSections.length === 0) {
            return this.buildFallbackSections(inquiry, heroTitle, introMessage, eventDate, defaults);
        }
        const id = () => randomUUID().slice(0, 9);
        const sections: Record<string, unknown>[] = [];
        for (const sectionDef of enabledSections) {
            const sId = id();
            const dateStr = eventDate ? new Date(eventDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';
            switch (sectionDef.type) {
                case 'hero': sections.push({ id: sId, type: 'hero', isVisible: true, data: { title: heroTitle, subtitle: dateStr || defaults.heroSubtitleTemplate || '', backgroundImageUrl: defaults.heroBackgroundUrl || '' } }); break;
                case 'text': sections.push({ id: sId, type: 'text', isVisible: true, data: { blocks: [{ type: 'paragraph', data: { text: introMessage } }] } }); break;
                case 'event-details': sections.push({ id: sId, type: 'event-details', isVisible: true, data: { title: 'Event Details', showVenue: true, showDate: true } }); break;
                case 'pricing': sections.push({ id: sId, type: 'pricing', isVisible: true, data: { packageId: inquiry.selected_package_id || null, items: [], showLineItems: true, showTotal: true, allowAddons: false } }); break;
                case 'package-details': sections.push({ id: sId, type: 'package-details', isVisible: true, data: { title: 'Your Package', showDescription: true, showItems: true } }); break;
                case 'films': sections.push({ id: sId, type: 'films', isVisible: true, data: { title: 'Your Films', showDuration: true } }); break;
                case 'schedule': sections.push({ id: sId, type: 'schedule', isVisible: true, data: { ownerType: 'inquiry', ownerId: inquiry.id, title: 'Your Timeline', showDetails: true } }); break;
                case 'subjects': sections.push({ id: sId, type: 'subjects', isVisible: true, data: { title: 'Key People', showRealNames: true } }); break;
                case 'locations': sections.push({ id: sId, type: 'locations', isVisible: true, data: { title: 'Locations', showAddress: true } }); break;
                case 'crew': sections.push({ id: sId, type: 'crew', isVisible: true, data: { title: 'Your Team' } }); break;
                case 'equipment': sections.push({ id: sId, type: 'equipment', isVisible: true, data: { title: 'Equipment' } }); break;
                case 'media': sections.push({ id: sId, type: 'media', isVisible: true, data: { items: [], layout: 'featured' } }); break;
                case 'terms': sections.push({ id: sId, type: 'terms', isVisible: true, data: { title: 'Terms & Conditions', termsText: defaults.termsText || '', customTerms: defaults.termsText || '' } }); break;
            }
        }
        return sections;
    }

    private buildFallbackSections(inquiry: ProposalInquiryInput, heroTitle: string, introMessage: string, eventDate: Date | null, defaults: ProposalDefaults): Record<string, unknown>[] {
        const id = () => randomUUID().slice(0, 9);
        const dateStr = eventDate ? new Date(eventDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';
        return [
            { id: id(), type: 'hero', isVisible: true, data: { title: heroTitle, subtitle: dateStr, backgroundImageUrl: '' } },
            { id: id(), type: 'text', isVisible: true, data: { blocks: [{ type: 'paragraph', data: { text: introMessage } }] } },
            { id: id(), type: 'event-details', isVisible: true, data: { title: 'Event Details', showVenue: true, showDate: true } },
            { id: id(), type: 'pricing', isVisible: true, data: { packageId: inquiry.selected_package_id || null, items: [], showLineItems: true, showTotal: true, allowAddons: false } },
            { id: id(), type: 'package-details', isVisible: true, data: { title: 'Your Package', showDescription: true, showItems: true } },
            { id: id(), type: 'films', isVisible: true, data: { title: 'Your Films', showDuration: true } },
            { id: id(), type: 'schedule', isVisible: true, data: { ownerType: 'inquiry', ownerId: inquiry.id, title: 'Your Timeline', showDetails: true } },
            { id: id(), type: 'subjects', isVisible: true, data: { title: 'Key People', showRealNames: true } },
            { id: id(), type: 'locations', isVisible: true, data: { title: 'Locations', showAddress: true } },
            { id: id(), type: 'terms', isVisible: true, data: { title: 'Terms & Conditions', termsText: defaults.termsText || '', customTerms: defaults.termsText || '' } },
        ];
    }
}
