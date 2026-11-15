import { Injectable, NotFoundException } from '@nestjs/common';
import { LocationPrecision, Prisma } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { PlaceSearchService } from './place-search.service';
import {
    planLocationResearch,
    readCustomerPlace,
    readLocks,
    researchKey,
    type CustomerPlace,
    type EnrichmentFill,
    type FieldSuggestion,
    type LibraryCandidate,
    type ResearchPlan,
} from './venue-identity';

type Role = 'ceremony' | 'reception';

@Injectable()
export class VenueResearchService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly places: PlaceSearchService,
    ) {}

    async research(inquiryId: number, brandId: number, options?: { force?: boolean; role?: Role | 'both' }) {
        const inquiry = await this.loadInquiry(inquiryId, brandId);
        const intake = this.intakeResponses(inquiry.inquiry_wizard_submissions);
        const roles: Role[] = options?.role && options.role !== 'both' ? [options.role] : ['ceremony', 'reception'];
        for (const role of roles) {
            if (role === 'reception' && text(intake, 'reception_same_place') !== 'no') continue;
            await this.researchRole(inquiry, brandId, intake, role, Boolean(options?.force));
        }
        if (text(intake, 'reception_same_place') !== 'no') {
            const ceremony = await this.prisma.inquiries.findUnique({
                where: { id: inquiryId },
                select: { ceremony_location_id: true, ceremony_customer_text: true },
            });
            const samePlace = text(intake, 'reception_same_place') === 'yes';
            await this.prisma.inquiries.update({
                where: { id: inquiryId },
                data: {
                    reception_location_id: samePlace ? ceremony?.ceremony_location_id ?? null : null,
                    reception_customer_text: samePlace ? ceremony?.ceremony_customer_text ?? null : null,
                    reception_candidates: Prisma.JsonNull,
                    reception_research_key: samePlace ? 'same' : 'unknown',
                },
            });
        }
    }

    async choose(inquiryId: number, brandId: number, role: Role, choice: { locationId?: number; osmId?: string }) {
        const inquiry = await this.loadInquiry(inquiryId, brandId);
        if (choice.locationId) {
            const row = await this.prisma.locationsLibrary.findFirst({
                where: { id: choice.locationId, brand_id: brandId, is_active: true },
            });
            if (!row) throw new NotFoundException('Location not found');
            await this.link(inquiryId, role, row.id, null);
            return;
        }
        const stored = role === 'ceremony' ? inquiry.ceremony_candidates : inquiry.reception_candidates;
        const candidates = Array.isArray(stored) ? stored as unknown as Candidate[] : [];
        const candidate = candidates.find((item) => item.osmId === choice.osmId);
        if (!candidate?.osmId) throw new NotFoundException('That place is no longer in the list');
        const existing = await this.prisma.locationsLibrary.findFirst({
            where: { brand_id: brandId, osm_id: candidate.osmId, is_active: true },
        });
        const locationId = existing?.id ?? (await this.createFromCandidate(brandId, candidate)).id;
        await this.link(inquiryId, role, locationId, null);
    }

    async confirm(inquiryId: number, brandId: number, role: Role) {
        const inquiry = await this.loadInquiry(inquiryId, brandId);
        const locationId = role === 'ceremony' ? inquiry.ceremony_location_id : inquiry.reception_location_id;
        if (!locationId) throw new NotFoundException('No location is linked');
        const row = await this.prisma.locationsLibrary.findFirst({ where: { id: locationId, is_active: true } });
        if (!row) throw new NotFoundException('Location not found');
        const locks = readLocks(row.field_locks);
        locks.coordinates = true;
        const discrepancy = row.identity_status === 'discrepancy';
        const data: Prisma.LocationsLibraryUpdateInput = {
            field_locks: locks,
            identity_status: discrepancy ? 'studio_confirmed' : 'verified',
        };
        if (!discrepancy && row.lat == null && row.suggested_lat != null && row.suggested_lng != null) {
            data.lat = row.suggested_lat;
            data.lng = row.suggested_lng;
            data.precision = LocationPrecision.EXACT;
        } else if (!discrepancy && row.lat != null) {
            data.precision = LocationPrecision.EXACT;
        }
        await this.prisma.locationsLibrary.update({ where: { id: row.id }, data });
    }

    private async researchRole(
        inquiry: LoadedInquiry,
        brandId: number,
        intake: Record<string, unknown>,
        role: Role,
        force: boolean,
    ) {
        const customer = readCustomerPlace(intake, role);
        const key = researchKey(customer);
        const previous = role === 'ceremony' ? inquiry.ceremony_research_key : inquiry.reception_research_key;
        if (!force && previous === key) return;
        const rows = await this.libraryRows(brandId);
        let osmResults: Awaited<ReturnType<PlaceSearchService['searchVenue']>> = [];
        let photo = null;
        if (customer.kind === 'area' && customer.text) {
            osmResults = await this.places.searchArea(customer.text);
        } else if (customer.kind === 'venue' && customer.name) {
            osmResults = await this.places.searchVenue(customer.name, customer.postcode);
            const draft = planLocationResearch({ customer, libraryRows: rows, osmResults });
            const target = draft.reuseId ? rows.find((row) => row.id === draft.reuseId) : null;
            if (!target?.photoUrl && !target?.locks.photo && (draft.outcome === 'create' || draft.outcome === 'reuse')) {
                photo = await this.places.findPhoto(target?.name || customer.name);
            }
        }
        const plan = planLocationResearch({ customer, libraryRows: rows, osmResults, photo });
        await this.apply(inquiry.id, brandId, role, customer, key, plan);
    }

    private async apply(inquiryId: number, brandId: number, role: Role, customer: CustomerPlace, key: string, plan: ResearchPlan) {
        if (plan.outcome === 'unknown') {
            await this.writeInquiry(inquiryId, role, { locationId: null, customerText: null, key, candidates: null });
            return;
        }
        if (plan.outcome === 'unresolved') {
            await this.writeInquiry(inquiryId, role, { locationId: null, customerText: customer.text, key, candidates: null });
            return;
        }
        if (plan.outcome === 'choice') {
            await this.writeInquiry(inquiryId, role, {
                locationId: null,
                customerText: customer.text,
                key,
                candidates: (plan.candidates ?? []).map(storedCandidate),
            });
            return;
        }
        if (plan.outcome === 'area') {
            const locationId = plan.reuseId ?? (await this.createArea(brandId, plan)).id;
            if (plan.reuseId) await this.applyFill(plan.reuseId, plan, false);
            await this.writeInquiry(inquiryId, role, { locationId, customerText: customer.text, key, candidates: null });
            return;
        }
        if (plan.outcome === 'reuse' && plan.reuseId) {
            await this.applyFill(plan.reuseId, plan, false);
            await this.writeInquiry(inquiryId, role, { locationId: plan.reuseId, customerText: customer.text, key, candidates: null });
            return;
        }
        if (plan.outcome === 'create' && plan.osm) {
            const existing = await this.prisma.locationsLibrary.findFirst({
                where: { brand_id: brandId, osm_type: plan.osm.osmType, osm_id: plan.osm.osmId, is_active: true },
            });
            const locationId = existing?.id ?? (await this.createVenue(brandId, plan)).id;
            if (existing) await this.applyFill(existing.id, plan, false);
            await this.writeInquiry(inquiryId, role, { locationId, customerText: customer.text, key, candidates: null });
        }
    }

    private async applyFill(locationId: number, plan: ResearchPlan, isNew: boolean) {
        const current = await this.prisma.locationsLibrary.findUnique({ where: { id: locationId } });
        if (!current) return;
        const fill = plan.fill ?? {};
        const data: Prisma.LocationsLibraryUpdateInput = {
            identity_status: plan.identityStatus,
            identity_note: plan.identityNote ?? null,
            research_suggestions: (plan.suggestions ?? []) as unknown as Prisma.InputJsonValue,
            researched_at: new Date(),
        };
        this.assignMissing(data, current, fill, isNew);
        await this.prisma.locationsLibrary.update({ where: { id: locationId }, data });
    }

    private assignMissing(
        data: Prisma.LocationsLibraryUpdateInput,
        current: { website: string | null; sourced_description: string | null; photo_url: string | null; osm_id: string | null; bbox_south: number | null },
        fill: EnrichmentFill,
        isNew: boolean,
    ) {
        if ((isNew || !current.website) && fill.website) data.website = fill.website;
        if ((isNew || !current.sourced_description) && fill.sourcedDescription) {
            data.sourced_description = fill.sourcedDescription;
            data.description_attribution = fill.descriptionAttribution;
        }
        if ((isNew || !current.photo_url) && fill.photoUrl) {
            data.photo_url = fill.photoUrl;
            data.photo_author = fill.photoAuthor;
            data.photo_license = fill.photoLicense;
            data.photo_source_url = fill.photoSourceUrl;
            data.photo_provenance = fill.photoProvenance;
        }
        if ((isNew || !current.osm_id) && fill.osmId) {
            data.osm_type = fill.osmType;
            data.osm_id = fill.osmId;
        }
        if (fill.bbox && (isNew || current.bbox_south == null)) {
            data.bbox_south = fill.bbox.south;
            data.bbox_north = fill.bbox.north;
            data.bbox_west = fill.bbox.west;
            data.bbox_east = fill.bbox.east;
        }
        if (fill.suggestedLat != null && fill.suggestedLng != null) {
            data.suggested_lat = fill.suggestedLat;
            data.suggested_lng = fill.suggestedLng;
        }
    }

    private async createArea(brandId: number, plan: ResearchPlan) {
        const area = plan.area!;
        return this.prisma.locationsLibrary.create({
            data: {
                name: area.name,
                brand_id: brandId,
                country: 'United Kingdom',
                precision: LocationPrecision.APPROXIMATE,
                identity_status: 'approximate',
                identity_note: plan.identityNote,
                osm_type: area.osmType,
                osm_id: area.osmId,
                bbox_south: area.boundingBox?.south,
                bbox_north: area.boundingBox?.north,
                bbox_west: area.boundingBox?.west,
                bbox_east: area.boundingBox?.east,
                researched_at: new Date(),
            },
        });
    }

    private async createVenue(brandId: number, plan: ResearchPlan) {
        const osm = plan.osm!;
        const fill = plan.fill ?? {};
        return this.prisma.locationsLibrary.create({
            data: {
                name: osm.name,
                address_line1: osm.address,
                city: osm.city,
                postal_code: osm.postcode,
                country: 'United Kingdom',
                brand_id: brandId,
                precision: LocationPrecision.APPROXIMATE,
                website: fill.website,
                sourced_description: fill.sourcedDescription,
                description_attribution: fill.descriptionAttribution,
                photo_url: fill.photoUrl,
                photo_author: fill.photoAuthor,
                photo_license: fill.photoLicense,
                photo_source_url: fill.photoSourceUrl,
                photo_provenance: fill.photoProvenance,
                osm_type: osm.osmType,
                osm_id: osm.osmId,
                suggested_lat: fill.suggestedLat,
                suggested_lng: fill.suggestedLng,
                identity_status: 'needs_review',
                identity_note: plan.identityNote,
                researched_at: new Date(),
            },
        });
    }

    private async createFromCandidate(brandId: number, candidate: Candidate) {
        return this.prisma.locationsLibrary.create({
            data: {
                name: candidate.name,
                address_line1: candidate.address,
                postal_code: candidate.postcode,
                country: 'United Kingdom',
                brand_id: brandId,
                precision: LocationPrecision.APPROXIMATE,
                website: candidate.website,
                sourced_description: candidate.description,
                description_attribution: candidate.description ? '© OpenStreetMap contributors' : null,
                osm_type: candidate.osmType,
                osm_id: candidate.osmId,
                suggested_lat: candidate.lat,
                suggested_lng: candidate.lng,
                identity_status: 'needs_review',
                identity_note: 'Chosen from more than one match. The pin is not confirmed.',
            },
        });
    }

    private async link(inquiryId: number, role: Role, locationId: number, candidates: unknown[] | null) {
        await this.writeInquiry(inquiryId, role, { locationId, customerText: undefined, key: undefined, candidates });
    }

    private async writeInquiry(inquiryId: number, role: Role, values: {
        locationId: number | null;
        customerText: string | null | undefined;
        key: string | undefined;
        candidates: unknown[] | null;
    }) {
        const prefix = role === 'ceremony' ? 'ceremony' : 'reception';
        await this.prisma.inquiries.update({
            where: { id: inquiryId },
            data: {
                [`${prefix}_location_id`]: values.locationId,
                ...(values.customerText !== undefined ? { [`${prefix}_customer_text`]: values.customerText } : {}),
                ...(values.key !== undefined ? { [`${prefix}_research_key`]: values.key } : {}),
                [`${prefix}_candidates`]: values.candidates == null ? Prisma.JsonNull : (values.candidates as Prisma.InputJsonValue),
            } as Prisma.inquiriesUpdateInput,
        });
    }

    private async libraryRows(brandId: number): Promise<LibraryCandidate[]> {
        const rows = await this.prisma.locationsLibrary.findMany({
            where: { brand_id: brandId, is_active: true },
            select: {
                id: true, name: true, address_line1: true, city: true, postal_code: true, lat: true, lng: true,
                website: true, sourced_description: true, photo_url: true, osm_id: true, field_locks: true,
            },
        });
        return rows.map((row) => ({
            id: row.id,
            name: row.name,
            addressLine1: row.address_line1,
            city: row.city,
            postalCode: row.postal_code,
            lat: row.lat,
            lng: row.lng,
            website: row.website,
            sourcedDescription: row.sourced_description,
            photoUrl: row.photo_url,
            osmId: row.osm_id,
            locks: readLocks(row.field_locks),
        }));
    }

    private async loadInquiry(inquiryId: number, brandId: number) {
        const inquiry = await this.prisma.inquiries.findFirst({
            where: { id: inquiryId, contact: { brand_id: brandId } },
            include: {
                inquiry_wizard_submissions: {
                    select: { responses: true, template: { select: { stage: true } } },
                },
            },
        });
        if (!inquiry) throw new NotFoundException(`Inquiry ${inquiryId} not found`);
        return inquiry;
    }

    private intakeResponses(submissions: Array<{ responses: unknown; template: { stage: string } }>): Record<string, unknown> {
        const intake = submissions.find((submission) => submission.template.stage === 'INTAKE');
        const record = intake?.responses;
        return record && typeof record === 'object' && !Array.isArray(record) ? record as Record<string, unknown> : {};
    }
}

type LoadedInquiry = {
    id: number;
    ceremony_research_key: string | null;
    reception_research_key: string | null;
    ceremony_candidates: unknown;
    reception_candidates: unknown;
    inquiry_wizard_submissions: Array<{ responses: unknown; template: { stage: string } }>;
};

interface Candidate {
    name: string;
    address: string | null;
    locationId?: number;
    osmType?: string;
    osmId?: string;
    lat?: number;
    lng?: number;
    postcode?: string | null;
    website?: string | null;
    description?: string | null;
}

function storedCandidate(candidate: { locationId?: number; osm?: { name: string; address: string | null; osmType: string; osmId: string; lat: number; lng: number; postcode: string | null; website: string | null; description: string | null }; name: string; address: string | null }): Candidate {
    return {
        name: candidate.name,
        address: candidate.address,
        locationId: candidate.locationId,
        osmType: candidate.osm?.osmType,
        osmId: candidate.osm?.osmId,
        lat: candidate.osm?.lat,
        lng: candidate.osm?.lng,
        postcode: candidate.osm?.postcode,
        website: candidate.osm?.website,
        description: candidate.osm?.description,
    };
}

function text(record: Record<string, unknown>, key: string): string | null {
    const value = record[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export type { FieldSuggestion };
