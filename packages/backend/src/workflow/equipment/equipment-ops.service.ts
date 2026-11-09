import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { equipment_rental_status } from '@prisma/client';
import { PrismaService } from '../../platform/prisma/prisma.service';
import { CreateEquipmentRentalDto } from './dto/create-equipment-rental.dto';
import { UpdateEquipmentRentalDto } from './dto/update-equipment-rental.dto';
import { CreateEquipmentMaintenanceDto } from './dto/create-equipment-maintenance.dto';
import { UpdateEquipmentMaintenanceDto } from './dto/update-equipment-maintenance.dto';
import {
    decodeRentalNotes,
    encodeRentalNotes,
    mapMaintenanceToApi,
    mapMaintenanceTypeToPrisma,
    mapRentalToApi,
    mapUiRentalStatusToPrisma,
} from './equipment-mappers';

const RENTAL_INCLUDE = {
    rented_by: { include: { contact: true } },
    client: { include: { contact: true } },
} as const;

@Injectable()
export class EquipmentOpsService {
    constructor(private readonly prisma: PrismaService) {}

    private async assertEquipment(equipmentId: number, brandId?: number) {
        const equipment = await this.prisma.equipment.findFirst({
            where: { id: equipmentId, ...(brandId ? { brand_id: brandId } : {}) },
            select: { id: true, brand_id: true },
        });
        if (!equipment) throw new NotFoundException(`Equipment with ID ${equipmentId} not found`);
        return equipment;
    }

    async listRentals(brandId?: number, equipmentId?: number, status?: string) {
        const mappedStatus =
            status === 'Active'
                ? { in: ['BOOKED', 'ACTIVE', 'OVERDUE'] as equipment_rental_status[] }
                : status === 'Completed'
                    ? 'RETURNED' as const
                    : status === 'Cancelled'
                        ? 'CANCELLED' as const
                        : undefined;

        const rows = await this.prisma.equipment_rentals.findMany({
            where: {
                ...(equipmentId ? { equipment_id: equipmentId } : {}),
                ...(mappedStatus ? { status: mappedStatus } : {}),
                ...(brandId ? { equipment: { brand_id: brandId } } : {}),
            },
            include: RENTAL_INCLUDE,
            orderBy: { rental_start_date: 'desc' },
        });
        return rows.map(mapRentalToApi);
    }

    async getRental(id: number, brandId?: number) {
        const row = await this.prisma.equipment_rentals.findFirst({
            where: { id, ...(brandId ? { equipment: { brand_id: brandId } } : {}) },
            include: RENTAL_INCLUDE,
        });
        if (!row) throw new NotFoundException(`Rental with ID ${id} not found`);
        return mapRentalToApi(row);
    }

    async createRental(dto: CreateEquipmentRentalDto, brandId?: number) {
        await this.assertEquipment(dto.equipment_id, brandId);
        const start = new Date(dto.start_date);
        const end = new Date(dto.end_date);
        if (end < start) throw new BadRequestException('Rental end date must be on or after the start date');

        const row = await this.prisma.equipment_rentals.create({
            data: {
                equipment_id: dto.equipment_id,
                project_id: dto.project_id,
                rental_start_date: start,
                rental_end_date: end,
                rental_rate: dto.daily_rate,
                total_cost: dto.total_cost,
                deposit_amount: dto.deposit_amount,
                status: start > new Date() ? 'BOOKED' : 'ACTIVE',
                notes: encodeRentalNotes(dto.renter_name, dto.renter_contact, dto.notes),
            },
            include: RENTAL_INCLUDE,
        });
        return mapRentalToApi(row);
    }

    async updateRental(id: number, dto: UpdateEquipmentRentalDto, brandId?: number) {
        const existing = await this.prisma.equipment_rentals.findFirst({
            where: { id, ...(brandId ? { equipment: { brand_id: brandId } } : {}) },
        });
        if (!existing) throw new NotFoundException(`Rental with ID ${id} not found`);

        const decoded = decodeRentalNotes(existing.notes);
        const renterName = dto.renter_name ?? decoded.renter_name ?? 'Unknown';
        const renterContact = dto.renter_contact ?? decoded.renter_contact;
        const notes = dto.notes !== undefined ? dto.notes : decoded.notes;
        const prismaStatus = mapUiRentalStatusToPrisma(dto.status);

        const row = await this.prisma.equipment_rentals.update({
            where: { id },
            data: {
                ...(dto.start_date ? { rental_start_date: new Date(dto.start_date) } : {}),
                ...(dto.end_date ? { rental_end_date: new Date(dto.end_date) } : {}),
                ...(dto.daily_rate != null ? { rental_rate: dto.daily_rate } : {}),
                ...(dto.total_cost != null ? { total_cost: dto.total_cost } : {}),
                ...(dto.deposit_amount != null ? { deposit_amount: dto.deposit_amount } : {}),
                ...(prismaStatus ? { status: prismaStatus } : {}),
                ...(dto.deposit_returned ? { status: 'RETURNED', actual_return_date: new Date() } : {}),
                notes: encodeRentalNotes(renterName, renterContact, notes),
            },
            include: RENTAL_INCLUDE,
        });
        return mapRentalToApi(row);
    }

    async returnRental(id: number, depositReturned = true, brandId?: number) {
        return this.updateRental(id, {
            status: 'Completed',
            deposit_returned: depositReturned,
        }, brandId);
    }

    async deleteRental(id: number, brandId?: number) {
        const existing = await this.prisma.equipment_rentals.findFirst({
            where: { id, ...(brandId ? { equipment: { brand_id: brandId } } : {}) },
            select: { id: true },
        });
        if (!existing) throw new NotFoundException(`Rental with ID ${id} not found`);
        await this.prisma.equipment_rentals.delete({ where: { id } });
    }

    async listMaintenance(brandId?: number, equipmentId?: number, status?: string) {
        const rows = await this.prisma.equipment_maintenance.findMany({
            where: {
                ...(equipmentId ? { equipment_id: equipmentId } : {}),
                ...(brandId ? { equipment: { brand_id: brandId } } : {}),
            },
            orderBy: { performed_date: 'desc' },
        });
        const mapped = rows.map(mapMaintenanceToApi);
        if (!status) return mapped;
        return mapped.filter((row) => row.status === status);
    }

    async listDueMaintenance(brandId?: number) {
        const rows = await this.prisma.equipment_maintenance.findMany({
            where: {
                next_due_date: { lte: new Date() },
                ...(brandId ? { equipment: { brand_id: brandId } } : {}),
            },
            orderBy: { next_due_date: 'asc' },
        });
        return rows.map(mapMaintenanceToApi);
    }

    async getMaintenance(id: number, brandId?: number) {
        const row = await this.prisma.equipment_maintenance.findFirst({
            where: { id, ...(brandId ? { equipment: { brand_id: brandId } } : {}) },
        });
        if (!row) throw new NotFoundException(`Maintenance record with ID ${id} not found`);
        return mapMaintenanceToApi(row);
    }

    async createMaintenance(dto: CreateEquipmentMaintenanceDto, brandId?: number) {
        await this.assertEquipment(dto.equipment_id, brandId);
        const row = await this.prisma.equipment_maintenance.create({
            data: {
                equipment_id: dto.equipment_id,
                maintenance_type: mapMaintenanceTypeToPrisma(dto.maintenance_type),
                description: dto.description,
                performed_date: new Date(dto.scheduled_date),
                performed_by: dto.performed_by,
                cost: dto.cost,
                notes: dto.notes,
            },
        });
        return mapMaintenanceToApi(row);
    }

    async updateMaintenance(id: number, dto: UpdateEquipmentMaintenanceDto, brandId?: number) {
        const existing = await this.prisma.equipment_maintenance.findFirst({
            where: { id, ...(brandId ? { equipment: { brand_id: brandId } } : {}) },
        });
        if (!existing) throw new NotFoundException(`Maintenance record with ID ${id} not found`);

        let notes = dto.notes ?? existing.notes;
        if (dto.status === 'In_Progress') notes = `IN_PROGRESS${notes ? ` ${notes}` : ''}`;
        if (dto.status === 'Cancelled') notes = `CANCELLED${notes ? ` ${notes}` : ''}`;

        const row = await this.prisma.equipment_maintenance.update({
            where: { id },
            data: {
                ...(dto.maintenance_type ? { maintenance_type: mapMaintenanceTypeToPrisma(dto.maintenance_type) } : {}),
                ...(dto.description ? { description: dto.description } : {}),
                ...(dto.scheduled_date ? { performed_date: new Date(dto.scheduled_date) } : {}),
                ...(dto.completed_date ? { performed_date: new Date(dto.completed_date), next_due_date: null } : {}),
                ...(dto.performed_by !== undefined ? { performed_by: dto.performed_by } : {}),
                ...(dto.cost != null ? { cost: dto.cost } : {}),
                ...(dto.status === 'Completed' ? { next_due_date: null } : {}),
                notes,
            },
        });
        return mapMaintenanceToApi(row);
    }

    async completeMaintenance(id: number, notes?: string, brandId?: number) {
        return this.updateMaintenance(id, {
            status: 'Completed',
            completed_date: new Date().toISOString(),
            notes,
        }, brandId);
    }

    async deleteMaintenance(id: number, brandId?: number) {
        const existing = await this.prisma.equipment_maintenance.findFirst({
            where: { id, ...(brandId ? { equipment: { brand_id: brandId } } : {}) },
            select: { id: true },
        });
        if (!existing) throw new NotFoundException(`Maintenance record with ID ${id} not found`);
        await this.prisma.equipment_maintenance.delete({ where: { id } });
    }
}
