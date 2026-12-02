/**
 * Review-database customers only.
 * Refuses to run unless DATABASE_URL points at the Neon review host.
 * One open wedding inquiry and one booked wedding project, two different couples.
 * Both use the Moonrise Wedding package (day, crew, film deliverable, payment schedule).
 */
import { PrismaClient } from '@prisma/client';
import { ProjectFilmCloneService } from '../../src/workflow/projects/project-film-clone.service';
import { ProjectPackageCloneService } from '../../src/workflow/projects/project-package-clone.service';

const db = new PrismaClient();

function assertReviewDatabase(): void {
    const url = process.env.DATABASE_URL ?? '';
    if (!url.includes('neon.tech')) {
        throw new Error('This seed only runs against the Neon review database.');
    }
}

async function upsertContact(input: {
    email: string;
    firstName: string;
    lastName: string;
    phone: string;
    brandId: number;
    type: 'Client_Lead' | 'Client';
}) {
    return db.contacts.upsert({
        where: { email: input.email },
        update: {
            first_name: input.firstName,
            last_name: input.lastName,
            phone_number: input.phone,
            brand_id: input.brandId,
            type: input.type,
        },
        create: {
            email: input.email,
            first_name: input.firstName,
            last_name: input.lastName,
            phone_number: input.phone,
            brand_id: input.brandId,
            type: input.type,
        },
    });
}

async function main(): Promise<void> {
    assertReviewDatabase();

    const brand = await db.brands.findFirst({ where: { name: 'Moonrise Films' } });
    if (!brand) throw new Error('Moonrise Films brand is missing. Run the studio seed first.');

    const weddingPackage = await db.service_packages.findFirst({
        where: { brand_id: brand.id, name: 'Moonrise Wedding', is_active: true },
    }) ?? await db.service_packages.findFirst({
        where: { brand_id: brand.id, event_category: 'Wedding', is_active: true },
        orderBy: { id: 'asc' },
    });
    if (!weddingPackage) throw new Error('No active Wedding package found for Moonrise.');

    const paymentSchedule = await db.payment_schedule_templates.findFirst({
        where: { brand_id: brand.id, name: '50/50 Split' },
    });
    const venue = await db.locationsLibrary.findFirst({
        where: { brand_id: brand.id },
        orderBy: { id: 'asc' },
    });

    const clone = new ProjectPackageCloneService(
        db as never,
        new ProjectFilmCloneService(db as never),
    );

    const emma = await upsertContact({
        email: 'emma.walsh.demo@example.com',
        firstName: 'Emma',
        lastName: 'Walsh',
        phone: '07700 900121',
        brandId: brand.id,
        type: 'Client_Lead',
    });
    const james = await upsertContact({
        email: 'james.carter.demo@example.com',
        firstName: 'James',
        lastName: 'Carter',
        phone: '07700 900122',
        brandId: brand.id,
        type: 'Client_Lead',
    });

    const inquiryDate = new Date('2027-06-12T12:00:00.000Z');
    let inquiry = await db.inquiries.findFirst({
        where: { contact_id: emma.id, event_category: 'Wedding', status: { not: 'Booked' } },
    });
    if (!inquiry) {
        inquiry = await db.inquiries.create({
            data: {
                contact_id: emma.id,
                wedding_date: inquiryDate,
                date_state: 'Exact',
                status: 'Proposal_Sent',
                event_category: 'Wedding',
                guest_count: '120',
                lead_source: 'Review',
                notes: 'Review inquiry. Proposal sent for the Moonrise Wedding package, with the wedding-film deliverable and the 50/50 payment schedule.',
                selected_package_id: weddingPackage.id,
                source_package_id: weddingPackage.id,
                package_contents_snapshot: weddingPackage.contents ?? undefined,
                preferred_payment_schedule_template_id: paymentSchedule?.id,
                ceremony_location_id: venue?.id,
                ceremony_customer_text: venue?.name,
            },
        });
    }

    const inquiryAccount = await db.clients.upsert({
        where: { inquiry_id: inquiry.id },
        update: { display_name: 'Emma Walsh & James Carter', account_type: 'Couple' },
        create: {
            contact_id: emma.id,
            brand_id: brand.id,
            inquiry_id: inquiry.id,
            display_name: 'Emma Walsh & James Carter',
            account_type: 'Couple',
        },
    });
    await db.inquiries.update({
        where: { id: inquiry.id },
        data: { client_id: inquiryAccount.id },
    });
    await db.client_contacts.upsert({
        where: { client_id_contact_id: { client_id: inquiryAccount.id, contact_id: emma.id } },
        update: { is_primary: true, account_role: 'primary' },
        create: { client_id: inquiryAccount.id, contact_id: emma.id, is_primary: true, account_role: 'primary', email_updates: true },
    });
    await db.client_contacts.upsert({
        where: { client_id_contact_id: { client_id: inquiryAccount.id, contact_id: james.id } },
        update: { account_role: 'partner' },
        create: { client_id: inquiryAccount.id, contact_id: james.id, is_primary: false, account_role: 'partner' },
    });

    const inquiryDays = await db.projectEventDay.count({ where: { inquiry_id: inquiry.id } });
    if (inquiryDays === 0) {
        await clone.clonePackageToInquiry(inquiry.id, weddingPackage.id, undefined, {
            guestCount: 120,
            eventDate: inquiryDate,
            venueName: venue?.name ?? 'The review venue',
        });
    }

    const existingProposal = await db.proposals.findFirst({ where: { inquiry_id: inquiry.id } });
    if (!existingProposal) {
        await db.proposals.create({
            data: {
                inquiry_id: inquiry.id,
                title: 'Walsh & Carter wedding',
                status: 'Sent',
                sent_at: new Date('2026-11-20T12:00:00.000Z'),
            },
        });
    }

    const aisha = await upsertContact({
        email: 'aisha.khan.demo@example.com',
        firstName: 'Aisha',
        lastName: 'Khan',
        phone: '07700 900221',
        brandId: brand.id,
        type: 'Client',
    });
    const ben = await upsertContact({
        email: 'ben.okafor.demo@example.com',
        firstName: 'Ben',
        lastName: 'Okafor',
        phone: '07700 900222',
        brandId: brand.id,
        type: 'Client',
    });

    let projectAccount = await db.clients.findFirst({
        where: { brand_id: brand.id, display_name: 'Aisha Khan & Ben Okafor' },
    });
    if (!projectAccount) {
        projectAccount = await db.clients.create({
            data: {
                contact_id: aisha.id,
                brand_id: brand.id,
                display_name: 'Aisha Khan & Ben Okafor',
                account_type: 'Couple',
            },
        });
    }
    await db.client_contacts.upsert({
        where: { client_id_contact_id: { client_id: projectAccount.id, contact_id: aisha.id } },
        update: { is_primary: true, account_role: 'primary' },
        create: { client_id: projectAccount.id, contact_id: aisha.id, is_primary: true, account_role: 'primary', email_updates: true },
    });
    await db.client_contacts.upsert({
        where: { client_id_contact_id: { client_id: projectAccount.id, contact_id: ben.id } },
        update: { account_role: 'partner' },
        create: { client_id: projectAccount.id, contact_id: ben.id, is_primary: false, account_role: 'partner' },
    });

    const projectDate = new Date('2026-09-05T12:00:00.000Z');
    let project = await db.projects.findFirst({
        where: { client_id: projectAccount.id, wedding_date: projectDate },
    });
    if (!project) {
        project = await db.projects.create({
            data: {
                client_id: projectAccount.id,
                contact_id: aisha.id,
                brand_id: brand.id,
                event_category: 'Wedding',
                project_name: 'Khan & Okafor Wedding',
                wedding_date: projectDate,
                booking_date: new Date('2026-02-14T12:00:00.000Z'),
                edit_start_date: new Date('2026-09-12T12:00:00.000Z'),
                delivery_date: new Date('2026-12-18T12:00:00.000Z'),
                phase: 'Post_Production',
                status: 'Active',
                source_package_id: weddingPackage.id,
                package_contents_snapshot: weddingPackage.contents ?? undefined,
                guest_count: '80',
                notes: 'Review project. Booked on the Moonrise Wedding package. The wedding film is in post-production, with delivery set for 18 December 2026.',
            },
        });
    }

    const projectDays = await db.projectEventDay.count({ where: { project_id: project.id } });
    if (projectDays === 0) {
        await clone.clonePackageToProject(project.id, weddingPackage.id, undefined, {
            guestCount: 80,
            eventDate: projectDate,
            venueName: venue?.name ?? 'The review venue',
        });
    }

    console.log(`Review customers ready. Inquiry ${inquiry.id}, project ${project.id}, package ${weddingPackage.id}.`);
}

main()
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await db.$disconnect();
    });
