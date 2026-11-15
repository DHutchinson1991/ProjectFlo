import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { CreateClientDto, UpdateClientDto } from './dto/clients.dto';
import { AddClientMemberDto } from './dto/add-client-member.dto';
import { $Enums } from '@prisma/client';
import { coupleLabel, readPartnerFromSubmissions } from './couple-name';
import { resolveAccountChoice } from './account-choice';
import { ensureClientsForBrand } from './ensure-client';

const accountBrandWhere = (brandId: number) => ({
    archived_at: null,
    OR: [
        { brand_id: brandId },
        { brand_id: null, contact: { brand_id: brandId } },
    ],
});

@Injectable()
export class ClientsService {
    constructor(private readonly prisma: PrismaService) { }

    async findAll(brandId: number) {
        await ensureClientsForBrand(this.prisma, brandId);
        const clients = await this.prisma.clients.findMany({
            where: accountBrandWhere(brandId),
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
                        memberships: true,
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
                display_name: client.display_name,
                account_type: client.account_type,
                member_count: client._count.memberships,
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
                ...accountBrandWhere(brandId),
            },
            include: {
                contact: true,
                memberships: {
                    orderBy: [{ is_primary: 'desc' }, { id: 'asc' }],
                    include: {
                        contact: {
                            select: {
                                id: true,
                                first_name: true,
                                last_name: true,
                                email: true,
                                phone_number: true,
                                type: true,
                            },
                        },
                    },
                },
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
            display_name: client.display_name,
            account_type: client.account_type,
            contact: {
                ...client.contact,
                full_name: coupleName,
            },
        };
    }

    async create(createClientDto: CreateClientDto, brandId: number) {
        const { email, ...contactData } = createClientDto;
        const existingContact = await this.prisma.contacts.findUnique({
            where: { email },
            select: { id: true, brand_id: true },
        });
        if (existingContact?.brand_id != null && existingContact.brand_id !== brandId) {
            throw new ConflictException({ message: 'This contact belongs to another brand.', code: 'ACCOUNT_BRAND_MISMATCH' });
        }

        const contact = await this.prisma.contacts.upsert({
            where: { email },
            update: {
                ...contactData,
                ...(existingContact?.brand_id == null ? { brand_id: brandId } : {}),
            },
            create: {
                email,
                ...contactData,
                brand_id: brandId,
                type: $Enums.contacts_type.Client,
            },
        });

        const memberships = await this.prisma.client_contacts.findMany({
            where: { contact_id: contact.id, client: { archived_at: null, brand_id: brandId } },
            select: { client_id: true, client: { select: { display_name: true } } },
        });
        const choice = resolveAccountChoice(memberships.map((membership) => ({
            id: membership.client_id,
            displayName: membership.client.display_name,
        })));
        if (choice.kind === 'selection_required') {
            throw new ConflictException({
                message: 'Choose which customer account this contact belongs to.',
                code: 'ACCOUNT_SELECTION_REQUIRED',
                accounts: choice.accounts,
            });
        }
        if (choice.kind === 'use') {
            const existing = await this.prisma.clients.findUnique({
                where: { id: choice.clientId },
                select: { id: true, archived_at: true },
            });
            if (existing?.archived_at) {
                await this.prisma.clients.update({
                    where: { id: existing.id },
                    data: { archived_at: null },
                });
            }
            if (existing) return this.findOne(existing.id, brandId);
        }

        const displayName = [contact.first_name, contact.last_name].filter(Boolean).join(' ') || 'Customer';
        const client = await this.prisma.clients.create({
            data: {
                contact_id: contact.id,
                brand_id: brandId,
                display_name: displayName,
                account_type: 'Individual',
                memberships: {
                    create: {
                        contact_id: contact.id,
                        is_primary: true,
                        account_role: 'primary',
                        email_updates: true,
                    },
                },
            },
            select: { id: true },
        });

        return this.findOne(client.id, brandId);
    }

    async update(id: number, updateClientDto: UpdateClientDto, brandId: number) {
        const client = await this.prisma.clients.findFirst({
            where: { id, ...accountBrandWhere(brandId) },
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
            where: { id, ...accountBrandWhere(brandId) },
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

    async addMember(clientId: number, brandId: number, dto: AddClientMemberDto) {
        const account = await this.prisma.clients.findFirst({
            where: { id: clientId, ...accountBrandWhere(brandId) },
            select: { id: true },
        });
        if (!account) throw new NotFoundException(`Client with ID ${clientId} not found.`);

        const existingContact = await this.prisma.contacts.findUnique({
            where: { email: dto.email },
            select: { id: true, brand_id: true, type: true },
        });
        if (existingContact?.brand_id != null && existingContact.brand_id !== brandId) {
            throw new ConflictException({ message: 'This contact belongs to another brand.', code: 'ACCOUNT_BRAND_MISMATCH' });
        }

        const contact = existingContact
            ? await this.prisma.contacts.update({
                where: { id: existingContact.id },
                data: {
                    first_name: dto.first_name,
                    last_name: dto.last_name,
                    phone_number: dto.phone_number,
                    ...(existingContact.brand_id == null ? { brand_id: brandId } : {}),
                },
            })
            : await this.prisma.contacts.create({
                data: {
                    email: dto.email,
                    first_name: dto.first_name,
                    last_name: dto.last_name,
                    phone_number: dto.phone_number,
                    brand_id: brandId,
                    type: $Enums.contacts_type.Client_Lead,
                },
            });

        const existingMembership = await this.prisma.client_contacts.findUnique({
            where: { client_id_contact_id: { client_id: account.id, contact_id: contact.id } },
        });
        if (!existingMembership) {
            await this.prisma.client_contacts.create({
                data: {
                    client_id: account.id,
                    contact_id: contact.id,
                    is_primary: false,
                    account_role: 'member',
                    email_updates: false,
                    sms_updates: false,
                },
            });
        }

        return this.findOne(account.id, brandId);
    }
}
