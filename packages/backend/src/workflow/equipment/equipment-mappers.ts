import {
    equipment_maintenance_type,
    equipment_rental_status,
} from '@prisma/client';

export type UiRentalStatus = 'Active' | 'Completed' | 'Cancelled';
export type UiMaintenanceStatus = 'Scheduled' | 'In_Progress' | 'Completed' | 'Cancelled';

interface RentalNotePayload {
    renter_name?: string;
    renter_contact?: string;
    notes?: string | null;
}

export function encodeRentalNotes(renterName: string, renterContact?: string, notes?: string | null): string {
    return JSON.stringify({
        renter_name: renterName,
        renter_contact: renterContact ?? '',
        notes: notes ?? '',
    } satisfies RentalNotePayload);
}

export function decodeRentalNotes(raw: string | null | undefined): RentalNotePayload {
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw) as RentalNotePayload;
        if (parsed && typeof parsed === 'object') return parsed;
    } catch {
        return { notes: raw };
    }
    return { notes: raw };
}

export function mapRentalStatusToUi(status: equipment_rental_status): UiRentalStatus {
    if (status === 'RETURNED') return 'Completed';
    if (status === 'CANCELLED') return 'Cancelled';
    return 'Active';
}

export function mapUiRentalStatusToPrisma(status?: UiRentalStatus): equipment_rental_status | undefined {
    if (status === 'Completed') return 'RETURNED';
    if (status === 'Cancelled') return 'CANCELLED';
    if (status === 'Active') return 'ACTIVE';
    return undefined;
}

export function mapMaintenanceTypeToPrisma(type: string): equipment_maintenance_type {
    const normalized = type.toUpperCase().replace(/[\s-]/g, '_') as equipment_maintenance_type;
    const allowed: equipment_maintenance_type[] = [
        'ROUTINE',
        'REPAIR',
        'UPGRADE',
        'CALIBRATION',
        'CLEANING',
        'INSPECTION',
    ];
    return allowed.includes(normalized) ? normalized : 'ROUTINE';
}

export function mapMaintenanceTypeToUi(type: equipment_maintenance_type): string {
    return type.charAt(0) + type.slice(1).toLowerCase();
}

export function mapRentalToApi(row: {
    id: number;
    equipment_id: number;
    project_id: number | null;
    rental_start_date: Date;
    rental_end_date: Date;
    rental_rate: unknown;
    total_cost: unknown;
    deposit_amount: unknown;
    status: equipment_rental_status;
    notes: string | null;
    created_at: Date;
    updated_at: Date;
    actual_return_date?: Date | null;
    rented_by?: { contact?: { first_name?: string | null; last_name?: string | null; email?: string | null } | null } | null;
    client?: { contact?: { first_name?: string | null; last_name?: string | null; email?: string | null } | null } | null;
}) {
    const decoded = decodeRentalNotes(row.notes);
    const crewName = [row.rented_by?.contact?.first_name, row.rented_by?.contact?.last_name].filter(Boolean).join(' ').trim();
    const clientName = [row.client?.contact?.first_name, row.client?.contact?.last_name].filter(Boolean).join(' ').trim();
    return {
        id: row.id,
        equipment_id: row.equipment_id,
        project_id: row.project_id ?? undefined,
        renter_name: decoded.renter_name || crewName || clientName || 'Unknown',
        renter_contact: decoded.renter_contact || row.rented_by?.contact?.email || row.client?.contact?.email || undefined,
        start_date: row.rental_start_date.toISOString(),
        end_date: row.rental_end_date.toISOString(),
        daily_rate: Number(row.rental_rate),
        total_cost: Number(row.total_cost),
        deposit_amount: row.deposit_amount != null ? Number(row.deposit_amount) : undefined,
        deposit_returned: row.status === 'RETURNED',
        status: mapRentalStatusToUi(row.status),
        notes: decoded.notes || undefined,
        created_at: row.created_at.toISOString(),
        updated_at: row.updated_at.toISOString(),
    };
}

export function mapMaintenanceToApi(row: {
    id: number;
    equipment_id: number;
    maintenance_type: equipment_maintenance_type;
    description: string;
    cost: unknown;
    performed_by: string | null;
    performed_date: Date;
    next_due_date: Date | null;
    notes: string | null;
    created_at: Date;
}) {
    const now = Date.now();
    const performed = row.performed_date.getTime();
    const due = row.next_due_date?.getTime();
    let status: UiMaintenanceStatus = 'Completed';
    if (due && due > now) status = 'Scheduled';
    else if (performed > now) status = 'Scheduled';
    else if (row.notes?.startsWith('IN_PROGRESS')) status = 'In_Progress';
    else if (row.notes?.startsWith('CANCELLED')) status = 'Cancelled';

    return {
        id: row.id,
        equipment_id: row.equipment_id,
        maintenance_type: mapMaintenanceTypeToUi(row.maintenance_type),
        description: row.description,
        scheduled_date: row.performed_date.toISOString(),
        completed_date: status === 'Completed' ? row.performed_date.toISOString() : undefined,
        performed_by: row.performed_by ?? undefined,
        cost: row.cost != null ? Number(row.cost) : undefined,
        notes: row.notes ?? undefined,
        status,
        created_at: row.created_at.toISOString(),
        updated_at: row.created_at.toISOString(),
    };
}
