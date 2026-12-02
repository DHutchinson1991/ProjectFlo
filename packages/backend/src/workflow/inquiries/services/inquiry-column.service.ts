import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { VenueResearchService } from '../../locations/venue-research/venue-research.service';
import {
    buildCustomerSnapshot,
    readSnapshotInput,
    snapshotFingerprint,
    venueFromIntake,
    venueFromStory,
} from '../customer-snapshot';

const PRIORITY_FIELDS: Array<[string, string]> = [
    ['venue_story', 'Venue'],
    ['couple_story', 'Their story'],
    ['most_excited', 'Most excited about'],
    ['must_have_shots', 'Must-have moments'],
    ['camera_comfort', 'Camera comfort'],
    ['style_preferences', 'Film style'],
    ['final_questions', 'Questions they asked'],
];

@Injectable()
export class InquiryColumnService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly research: VenueResearchService,
    ) {}

    async getBrief(inquiryId: number, brandId: number) {
        const inquiry = await this.load(inquiryId, brandId);
        const intake = record(inquiry.inquiry_wizard_submissions.find((item) => item.template.stage === 'INTAKE')?.responses);
        const discovery = inquiry.inquiry_wizard_submissions.find((item) => item.template.stage === 'DISCOVERY_CALL');
        const discoveryResponses = record(discovery?.responses);
        const sentiment = record(discovery?.sentiment);
        const resolvedVenue = firstFilled(
            inquiry.ceremony_location?.name,
            inquiry.ceremony_customer_text,
            inquiry.reception_location?.name,
            inquiry.reception_customer_text,
        );
        const input = readSnapshotInput({
            booker: joinName(inquiry.contact.first_name, inquiry.contact.last_name),
            intake,
            discoveryResponses,
            discoverySentiment: sentiment,
            dateState: inquiry.date_state,
            eventDate: inquiry.wedding_date,
            eventTimeframe: inquiry.event_timeframe,
            eventCategory: inquiry.event_category,
            resolvedVenue,
        });
        const generated = buildCustomerSnapshot(input);
        const currentFingerprint = snapshotFingerprint(input);
        const manual = inquiry.snapshot_mode === 'manual';
        const ceremonyCustomerText = firstFilled(
            inquiry.ceremony_customer_text,
            venueFromIntake(intake),
            venueFromStory(text(discoveryResponses, 'venue_story')),
        );
        return {
            // Automatic mode always reflects current answers so venue_story / linked places show without a forced restore.
            snapshot: manual ? inquiry.customer_snapshot : generated,
            snapshotMode: manual ? 'manual' : 'automatic',
            snapshotStale: manual && inquiry.snapshot_fingerprint !== currentFingerprint,
            priorities: priorities(discoveryResponses),
            ceremony: this.placeView('ceremony', ceremonyCustomerText, inquiry.ceremony_location, inquiry.ceremony_candidates, intake),
            reception: this.placeView('reception', inquiry.reception_customer_text, inquiry.reception_location, inquiry.reception_candidates, intake),
            receptionSamePlace: text(intake, 'reception_same_place') === 'yes',
            receptionState: text(intake, 'reception_same_place') === 'yes'
                ? 'same'
                : text(intake, 'reception_same_place') === 'no'
                    ? 'different'
                    : text(intake, 'reception_same_place') === 'unsure'
                        ? 'unsure'
                        : 'unset',
            agreedLocations: await this.agreedLocations(inquiry),
        };
    }

    async onIntakeSaved(inquiryId: number, brandId: number) {
        try {
            await this.research.research(inquiryId, brandId);
            await this.refreshSnapshot(inquiryId, brandId, false);
        } catch {
            // A failed lookup leaves the inquiry usable.
        }
    }

    async onDiscoverySaved(inquiryId: number, brandId: number) {
        try {
            await this.refreshSnapshot(inquiryId, brandId, false);
        } catch {
            // The questionnaire save still stands.
        }
    }

    async refresh(inquiryId: number, brandId: number) {
        await this.research.research(inquiryId, brandId, { force: true });
        await this.refreshSnapshot(inquiryId, brandId, false);
        return this.getBrief(inquiryId, brandId);
    }

    async choose(inquiryId: number, brandId: number, role: 'ceremony' | 'reception', choice: { locationId?: number; osmId?: string }) {
        await this.research.choose(inquiryId, brandId, role, choice);
        return this.getBrief(inquiryId, brandId);
    }

    async confirm(inquiryId: number, brandId: number, role: 'ceremony' | 'reception') {
        await this.research.confirm(inquiryId, brandId, role);
        return this.getBrief(inquiryId, brandId);
    }

    async saveSnapshot(inquiryId: number, brandId: number, text: string) {
        await this.load(inquiryId, brandId);
        await this.prisma.inquiries.update({
            where: { id: inquiryId },
            data: { customer_snapshot: text.trim(), snapshot_mode: 'manual' },
        });
        return this.getBrief(inquiryId, brandId);
    }

    async restoreSnapshot(inquiryId: number, brandId: number) {
        await this.prisma.inquiries.update({
            where: { id: inquiryId },
            data: { snapshot_mode: 'automatic' },
        });
        await this.refreshSnapshot(inquiryId, brandId, true);
        return this.getBrief(inquiryId, brandId);
    }

    private async refreshSnapshot(inquiryId: number, brandId: number, force: boolean) {
        const inquiry = await this.load(inquiryId, brandId);
        if (!force && inquiry.snapshot_mode === 'manual') return;
        const intake = record(inquiry.inquiry_wizard_submissions.find((item) => item.template.stage === 'INTAKE')?.responses);
        const discovery = inquiry.inquiry_wizard_submissions.find((item) => item.template.stage === 'DISCOVERY_CALL');
        const discoveryResponses = record(discovery?.responses);
        const resolvedVenue = firstFilled(
            inquiry.ceremony_location?.name,
            inquiry.ceremony_customer_text,
            inquiry.reception_location?.name,
            inquiry.reception_customer_text,
        );
        const input = readSnapshotInput({
            booker: joinName(inquiry.contact.first_name, inquiry.contact.last_name),
            intake,
            discoveryResponses,
            discoverySentiment: record(discovery?.sentiment),
            dateState: inquiry.date_state,
            eventDate: inquiry.wedding_date,
            eventTimeframe: inquiry.event_timeframe,
            eventCategory: inquiry.event_category,
            resolvedVenue,
        });
        await this.prisma.inquiries.update({
            where: { id: inquiryId },
            data: {
                customer_snapshot: buildCustomerSnapshot(input),
                snapshot_mode: 'automatic',
                snapshot_fingerprint: snapshotFingerprint(input),
            },
        });
    }

    private placeView(
        role: 'ceremony' | 'reception',
        customerText: string | null,
        location: LocationRow | null,
        candidates: unknown,
        intake: Record<string, unknown>,
    ) {
        const same = text(intake, 'reception_same_place');
        if (role === 'reception' && same !== 'no') {
            if (same !== 'yes') {
                return { role, kind: 'unknown', label: 'Unknown', customerText: null, locationId: null, showPin: false, name: null, address: null, website: null, description: null, attribution: null, photoUrl: null, photoAuthor: null, photoLicense: null, photoSourceUrl: null, photoProvenance: null, lat: null, lng: null, pinSource: null, bounds: null, identityNote: null, filmingNotes: null, suggestions: [], candidates: [] };
            }
        }
        const list = Array.isArray(candidates) ? candidates as Array<{ name?: string; address?: string | null; locationId?: number; osmId?: string }> : [];
        if (!location && list.length > 0) {
            return emptyView(role, customerText, 'choice', 'Choose a venue', list.map((item) => ({
                name: item.name || 'Unnamed place',
                address: item.address ?? null,
                locationId: item.locationId,
                osmId: item.osmId,
            })));
        }
        if (!location) {
            return emptyView(
                role,
                customerText,
                'unknown',
                customerText ? 'Named' : 'Unknown',
                [],
            );
        }
        const approximate = location.identity_status === 'approximate' || location.precision === 'APPROXIMATE' && location.lat == null && location.suggested_lat == null;
        const bounds = location.bbox_south != null && location.bbox_north != null && location.bbox_west != null && location.bbox_east != null
            ? { south: location.bbox_south, north: location.bbox_north, west: location.bbox_west, east: location.bbox_east }
            : null;
        const studioPin = location.lat != null && location.lng != null;
        const mapPin = !studioPin && location.suggested_lat != null && location.suggested_lng != null && location.identity_status !== 'discrepancy' && !approximate;
        const label = location.identity_status === 'approximate' || approximate
            ? 'Approximate'
            : location.identity_status === 'discrepancy'
                ? 'Needs review'
                : location.identity_status === 'verified'
                    ? 'Verified'
                    : location.identity_status === 'studio_confirmed'
                        ? 'Studio pin kept'
                        : 'Needs review';
        return {
            role,
            kind: approximate ? 'area' : 'venue',
            label,
            identity: location.identity_status,
            customerText,
            locationId: location.id,
            name: location.name,
            address: [location.address_line1, location.city, location.postal_code].filter(Boolean).join(', ') || null,
            website: location.website,
            description: location.sourced_description,
            attribution: location.description_attribution,
            photoUrl: approximate ? null : location.photo_url,
            photoAuthor: approximate ? null : location.photo_author,
            photoLicense: approximate ? null : location.photo_license,
            photoSourceUrl: approximate ? null : location.photo_source_url,
            photoProvenance: approximate ? null : location.photo_provenance,
            showPin: studioPin || mapPin,
            lat: studioPin ? location.lat : mapPin ? location.suggested_lat : null,
            lng: studioPin ? location.lng : mapPin ? location.suggested_lng : null,
            pinSource: studioPin ? 'studio' : mapPin ? 'map' : null,
            bounds,
            identityNote: location.identity_note,
            filmingNotes: location.notes,
            suggestions: Array.isArray(location.research_suggestions) ? location.research_suggestions : [],
            candidates: [],
        };
    }

    /** Booked projects own the location slots. Read those frozen names, not the live inquiry link. */
    private async agreedLocations(inquiry: { id: number; project: { id: number } | null; schedule_location_slots: Array<{ name: string | null; address: string | null }> }) {
        const ownedByInquiry = inquiry.schedule_location_slots.filter((slot) => slot.name || slot.address);
        const projectId = inquiry.project?.id ?? null;
        if (ownedByInquiry.length > 0 || !projectId) {
            return ownedByInquiry.map((slot) => ({ name: slot.name, address: slot.address }));
        }
        const ownedByProject = await this.prisma.projectLocationSlot.findMany({
            where: { project_id: projectId },
            select: { name: true, address: true, location_number: true, location: { select: { name: true, address_line1: true, city: true } } },
            orderBy: { location_number: 'asc' },
        });
        return ownedByProject
            .map((slot) => ({
                name: slot.name || slot.location?.name || null,
                address: slot.address || [slot.location?.address_line1, slot.location?.city].filter(Boolean).join(', ') || null,
            }))
            .filter((slot) => slot.name || slot.address);
    }

    private async load(inquiryId: number, brandId: number) {
        const inquiry = await this.prisma.inquiries.findFirst({
            where: { id: inquiryId, contact: { brand_id: brandId } },
            include: {
                contact: { select: { first_name: true, last_name: true } },
                inquiry_wizard_submissions: { select: { responses: true, sentiment: true, template: { select: { stage: true } } } },
                ceremony_location: true,
                reception_location: true,
                project: { select: { id: true } },
                schedule_location_slots: { select: { name: true, address: true, project_id: true } },
            },
        });
        if (!inquiry) throw new NotFoundException(`Inquiry ${inquiryId} not found`);
        return inquiry;
    }
}

type LocationRow = {
    id: number;
    name: string;
    address_line1: string | null;
    city: string | null;
    postal_code: string | null;
    lat: number | null;
    lng: number | null;
    precision: 'EXACT' | 'APPROXIMATE';
    notes: string | null;
    website: string | null;
    sourced_description: string | null;
    description_attribution: string | null;
    photo_url: string | null;
    photo_author: string | null;
    photo_license: string | null;
    photo_source_url: string | null;
    photo_provenance: string | null;
    bbox_south: number | null;
    bbox_north: number | null;
    bbox_west: number | null;
    bbox_east: number | null;
    suggested_lat: number | null;
    suggested_lng: number | null;
    identity_status: string | null;
    identity_note: string | null;
    research_suggestions: Prisma.JsonValue | null;
};

function emptyView(role: 'ceremony' | 'reception', customerText: string | null, kind: string, label: string, candidates: unknown[]) {
    return {
        role, kind, label, identity: null, customerText, locationId: null, showPin: false, name: null, address: null, website: null,
        description: null, attribution: null, photoUrl: null, photoAuthor: null, photoLicense: null, photoSourceUrl: null,
        photoProvenance: null, lat: null, lng: null, pinSource: null, bounds: null, identityNote: null, filmingNotes: null,
        suggestions: [], candidates,
    };
}

function priorities(responses: Record<string, unknown>) {
    return PRIORITY_FIELDS.flatMap(([key, label]) => {
        const value = responses[key];
        const textValue = Array.isArray(value)
            ? value.filter((item) => typeof item === 'string' && item.trim()).join(', ')
            : typeof value === 'string' ? value.trim() : '';
        return textValue ? [{ label, text: textValue }] : [];
    });
}

function record(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(recordValue: Record<string, unknown>, key: string): string | null {
    const value = recordValue[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function joinName(first: string | null, last: string | null): string | null {
    const name = [first, last].filter(Boolean).join(' ').trim();
    return name || null;
}

function firstFilled(...values: Array<string | null | undefined>): string | null {
    for (const value of values) {
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
}
