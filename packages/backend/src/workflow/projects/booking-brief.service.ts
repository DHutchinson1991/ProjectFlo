import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { buildCustomerSnapshot, readSnapshotInput } from '../inquiries/customer-snapshot';
import {
    BookedPlace,
    BookingBrief,
    customerPriorities,
    nextReceptionSlot,
    placeCertainty,
    readBookingBrief,
    receptionState,
    venueNote,
    withBookingBrief,
} from './booking-brief';

type Db = Prisma.TransactionClient | PrismaService;

const locationSelect = {
    id: true,
    name: true,
    address_line1: true,
    city: true,
    postal_code: true,
    identity_status: true,
    identity_note: true,
    precision: true,
    lat: true,
    suggested_lat: true,
} as const;

/**
 * Freezes the inquiry's customer description and both venues onto the project.
 * A later inquiry edit does not change this copy. The studio can bring newer
 * customer information across on purpose. That action does not rewrite the
 * schedule or the package.
 */
@Injectable()
export class BookingBriefService {
    constructor(private readonly prisma: PrismaService) {}

    async preserve(db: Db, projectId: number): Promise<BookingBrief> {
        return this.write(db, projectId, { source: 'inquiry', venues: true, replace: true });
    }

    async save(
        projectId: number,
        brandId: number | undefined,
        action: { action?: string; source?: string },
    ): Promise<BookingBrief> {
        const project = await this.prisma.projects.findFirst({
            where: { id: projectId, ...(brandId ? { brand_id: brandId } : {}) },
            select: { id: true, package_contents_snapshot: true },
        });
        if (!project) throw new NotFoundException(`Project ${projectId} not found`);
        const existing = readBookingBrief(project.package_contents_snapshot);
        const refresh = action.action === 'refresh';
        if (!refresh && existing) {
            throw new BadRequestException('This project already has the customer information saved at booking.');
        }
        const source = action.source === 'answers' ? 'answers' : 'inquiry';
        return this.prisma.$transaction((tx) => this.write(tx, projectId, {
            source,
            venues: !refresh,
            replace: true,
        }));
    }

    private async write(
        db: Db,
        projectId: number,
        options: { source: 'inquiry' | 'answers'; venues: boolean; replace: boolean },
    ): Promise<BookingBrief> {
        const project = await db.projects.findUnique({
            where: { id: projectId },
            select: { id: true, inquiry_id: true, package_contents_snapshot: true },
        });
        if (!project?.inquiry_id) throw new NotFoundException(`Project ${projectId} has no inquiry`);

        const inquiry = await db.inquiries.findUnique({
            where: { id: project.inquiry_id },
            include: {
                contact: { select: { first_name: true, last_name: true } },
                inquiry_wizard_submissions: {
                    select: { responses: true, sentiment: true, template: { select: { stage: true } } },
                },
                ceremony_location: { select: locationSelect },
                reception_location: { select: locationSelect },
            },
        });
        if (!inquiry) throw new NotFoundException(`Inquiry ${project.inquiry_id} not found`);

        const intake = record(inquiry.inquiry_wizard_submissions.find((item) => item.template.stage === 'INTAKE')?.responses);
        const discovery = inquiry.inquiry_wizard_submissions.find((item) => item.template.stage === 'DISCOVERY_CALL');
        const discoveryResponses = record(discovery?.responses);
        const same = text(intake, 'reception_same_place');
        const state = receptionState(same);
        const resolvedVenue = [
            inquiry.ceremony_location?.name,
            inquiry.ceremony_customer_text,
            inquiry.reception_location?.name,
            inquiry.reception_customer_text,
        ].find((value) => typeof value === 'string' && value.trim())?.trim() ?? null;
        const generated = buildCustomerSnapshot(readSnapshotInput({
            booker: joinName(inquiry.contact.first_name, inquiry.contact.last_name),
            intake,
            discoveryResponses,
            discoverySentiment: record(discovery?.sentiment),
            dateState: inquiry.date_state,
            eventDate: inquiry.wedding_date,
            eventTimeframe: inquiry.event_timeframe,
            eventCategory: inquiry.event_category,
            resolvedVenue,
        }));
        const snapshot = options.source === 'answers'
            ? generated
            : (inquiry.customer_snapshot?.trim() || generated);

        const ceremony = this.place('ceremony', inquiry.ceremony_customer_text, inquiry.ceremony_location);
        const reception = state === 'different'
            ? this.place('reception', inquiry.reception_customer_text, inquiry.reception_location)
            : null;
        const brief: BookingBrief = {
            captured_at: new Date().toISOString(),
            snapshot,
            priorities: customerPriorities(discoveryResponses),
            ceremony,
            reception,
            receptionState: state,
        };

        await db.projects.update({
            where: { id: projectId },
            data: {
                package_contents_snapshot: withBookingBrief(project.package_contents_snapshot, brief) as Prisma.InputJsonValue,
            },
        });

        if (options.venues) await this.ensureVenues(db, projectId, ceremony, reception, state);
        return brief;
    }

    private place(
        role: 'ceremony' | 'reception',
        customerText: string | null,
        location: {
            id: number;
            name: string;
            address_line1: string | null;
            city: string | null;
            postal_code: string | null;
            identity_status: string | null;
            identity_note: string | null;
            precision: string;
            lat: number | null;
            suggested_lat: number | null;
        } | null,
    ): BookedPlace {
        const certainty = placeCertainty(location);
        const line = location?.address_line1?.trim() || null;
        const city = location?.city?.trim() || null;
        const postcode = location?.postal_code?.trim() || null;
        const address = line && city && line.toLowerCase().includes(city.toLowerCase())
            ? line
            : [line, city, postcode].filter(Boolean).join(', ') || null;
        const given = customerText?.trim() || null;
        const libraryName = location?.name?.trim() || null;
        return {
            role,
            customerText,
            name: libraryName || given,
            address,
            locationId: location?.id ?? null,
            label: certainty.label,
            identity: certainty.identity,
            identityNote: location?.identity_note ?? null,
        };
    }

    private async ensureVenues(
        db: Db,
        projectId: number,
        ceremony: BookedPlace | null,
        reception: BookedPlace | null,
        state: BookingBrief['receptionState'],
    ) {
        const slots = await db.projectLocationSlot.findMany({
            where: { project_id: projectId },
            orderBy: { location_number: 'asc' },
            select: { id: true, name: true, notes: true, location_number: true, project_event_day_id: true },
        });
        const ceremonySlot = slots[0];
        if (ceremonySlot && !ceremonySlot.notes && ceremony?.label) {
            await db.projectLocationSlot.update({
                where: { id: ceremonySlot.id },
                data: { notes: venueNote('Ceremony', ceremony.label, ceremony.identityNote) },
            });
        }
        const plan = nextReceptionSlot({
            receptionState: state,
            receptionName: reception?.name ?? null,
            existing: slots,
        });
        if (!plan || !reception) return;
        await db.projectLocationSlot.create({
            data: {
                project_id: projectId,
                project_event_day_id: plan.project_event_day_id,
                location_number: plan.location_number,
                order_index: plan.location_number,
                name: reception.name,
                address: reception.address,
                location_id: reception.locationId,
                notes: venueNote('Reception', reception.label, reception.identityNote),
            },
        });
    }
}

function record(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(source: Record<string, unknown>, key: string): string | null {
    const value = source[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function joinName(first: string | null, last: string | null): string | null {
    const name = [first, last].filter(Boolean).join(' ').trim();
    return name || null;
}
