import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { CreateClientDto, UpdateClientDto } from './dto/clients.dto';
import { $Enums } from '@prisma/client';
import { coupleLabel, readPartnerFromSubmissions } from './couple-name';
import { ensureClientsForBrand } from './ensure-client';

@Injectable()
export class ClientsService {
    constructor(private readonly prisma: PrismaService) { }

    async findAll(brandId: number) {
        await ensureClientsForBrand(this.prisma, brandId);
        const clients = await this.prisma.clients.findMany({
            where: {
                archived_at: null,
                contact: {
                    brand_id: brandId,
                },
            },
            include: {
                contact: {
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        email: true,
                        phone_number: true,
                        company_name: true,
                        type: true,
                    },
                },
                inquiry: {
                    select: {
                        id: true,
                        status: true,
                        wedding_date: true,
                        inquiry_wizard_submissions: {
                            orderBy: { submitted_at: 'asc' },
                            take: 20,
                            select: { responses: true },
                        },
                    },
                },
                projects: {
                    where: {
                        archived_at: null,
                    },
                    select: {
                        id: true,
                        project_name: true,
                        wedding_date: true,
                        status: true,
                    },
                    orderBy: {
                        wedding_date: 'desc',
                    },
                    take: 1,
                },
                _count: {
                    select: {
                        projects: { where: { archived_at: null } },
                    },
                },
            },
            orderBy: {
                id: 'desc',
            },
        });

        return clients.map((client) => {
            const latestProject = client.projects[0];
            const partnerName = readPartnerFromSubmissions(client.inquiry?.inquiry_wizard_submissions);
            const coupleName = coupleLabel(client.contact.first_name, client.contact.last_name, partnerName);
            return {
                id: client.id,
                contact: {
                    id: client.contact.id,
                    first_name: client.contact.first_name,
                    last_name: client.contact.last_name,
                    email: client.contact.email,
                    phone_number: client.contact.phone_number,
                    company_name: client.contact.company_name,
                    type: client.contact.type,
                    full_name: coupleName,
                },
                contact_id: client.contact_id,
                partner_name: partnerName,
                couple_name: coupleName,
                inquiry_id: client.inquiry?.id ?? null,
                inquiry_status: client.inquiry?.status ?? null,
                latest_project_id: latestProject?.id ?? null,
                latest_project_name: latestProject?.project_name || null,
                latest_project_status: latestProject?.status || null,
                latest_wedding_date: latestProject?.wedding_date || client.inquiry?.wedding_date || null,
                project_count: client._count.projects,
            };
        });
    }

    async findOne(id: number, brandId: number) {
        const client = await this.prisma.clients.findFirst({
            where: {
                id,
                archived_at: null,
                contact: {
                    brand_id: brandId,
                },
            },
            include: {
                contact: true, // Include all contact fields
                projects: {
                    where: { archived_at: null },
                    orderBy: { wedding_date: 'desc' },
                    include: {
                        invoices: {
                            orderBy: { due_date: 'asc' },
                            select: {
                                id: true,
                                invoice_number: true,
                                status: true,
                                amount: true,
                                due_date: true,
                                currency: true,
                            },
                        },
                    },
                },
                inquiry: {
                    include: {
                        contact: true,
                        inquiry_wizard_submissions: {
                            orderBy: { submitted_at: 'asc' },
                            take: 20,
                            select: { responses: true },
                        },
                    },
                }
            },
        });

        if (!client) {
            throw new NotFoundException(`Client with ID ${id} not found`);
        }

        const partnerName = readPartnerFromSubmissions(client.inquiry?.inquiry_wizard_submissions);
        const coupleName = coupleLabel(client.contact.first_name, client.contact.last_name, partnerName);
        return {
            ...client,
            projects: client.projects.map((project) => ({
                ...project,
                invoices: project.invoices.map((invoice) => ({
                    id: invoice.id,
                    invoice_number: invoice.invoice_number,
                    status: invoice.status,
                    amount: invoice.amount.toString(),
                    due_date: invoice.due_date,
                    currency: invoice.currency,
                })),
            })),
            partner_name: partnerName,
            couple_name: coupleName,
            contact: {
                ...client.contact,
                full_name: coupleName,
            },
        };
    }

    async create(createClientDto: CreateClientDto, brandId: number) {
        const { email, ...contactData } = createClientDto;

        // Use upsert to handle cases where a contact with that email might already exist
        const contact = await this.prisma.contacts.upsert({
            where: { email },
            update: { ...contactData, type: $Enums.contacts_type.Client },
            create: {
                email,
                ...contactData,
                brand_id: brandId,
                type: $Enums.contacts_type.Client,
            },
        });

        const existing = await this.prisma.clients.findUnique({
            where: { contact_id: contact.id },
            select: { id: true, archived_at: true },
        });
        if (existing) {
            if (existing.archived_at) {
                await this.prisma.clients.update({
                    where: { id: existing.id },
                    data: { archived_at: null },
                });
            }
            return this.findOne(existing.id, brandId);
        }

        const client = await this.prisma.clients.create({
            data: {
                contact_id: contact.id,
            },
            include: { contact: true }
        });

        return this.findOne(client.id, brandId); // Reuse findOne to return a consistent shape
    }

    async update(id: number, updateClientDto: UpdateClientDto, brandId: number) {
        const client = await this.prisma.clients.findFirst({
            where: { id, contact: { brand_id: brandId } },
        });

        if (!client) {
            throw new NotFoundException(`Client with ID ${id} not found.`);
        }

        await this.prisma.contacts.update({
            where: { id: client.contact_id },
            data: updateClientDto,
        });

        return this.findOne(id, brandId);
    }

    async remove(id: number, brandId: number) {
        const client = await this.prisma.clients.findFirst({
            where: { id, contact: { brand_id: brandId } },
        });

        if (!client) {
            throw new NotFoundException(`Client with ID ${id} not found.`);
        }

        await this.prisma.clients.update({
            where: { id },
            data: { archived_at: new Date() },
        });

        return { message: 'Client archived successfully' };
    }
}
