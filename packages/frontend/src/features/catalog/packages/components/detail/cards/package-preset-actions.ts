import { crewSlotsApi } from '@/features/workflow/scheduling/shared';
import type { CrewPreset } from '@/features/workflow/crew/types/crew-presets';
import type { EquipmentPreset } from '@/features/workflow/equipment/types/equipment-presets';
import type { PackageCrewSlotRecord } from '../../../types';

function onDay(slot: PackageCrewSlotRecord, dayId: number): boolean {
    const joinId = (slot as PackageCrewSlotRecord & { package_event_day_id?: number }).package_event_day_id;
    return slot.event_day_template_id === dayId || joinId === dayId;
}

export async function replaceDayCrewWithPreset(
    packageId: number,
    dayId: number,
    preset: CrewPreset,
): Promise<PackageCrewSlotRecord[]> {
    const existing = await crewSlotsApi.packageDay.getAll(packageId) as PackageCrewSlotRecord[];
    const current = existing.filter((slot) => onDay(slot, dayId));
    for (const slot of current) {
        await crewSlotsApi.packageDay.remove(slot.id);
    }
    for (const presetSlot of [...preset.slots].sort((a, b) => a.order_index - b.order_index)) {
        const created = await crewSlotsApi.packageDay.add(packageId, {
            package_event_day_id: dayId,
            job_role_id: presetSlot.job_role_id,
            crew_id: presetSlot.crew_id,
            hours: 8,
        }) as { id: number };
        if (presetSlot.equipment_id) {
            await crewSlotsApi.packageDay.setEquipment(created.id, [
                { equipment_id: presetSlot.equipment_id, is_primary: true },
            ]);
        }
    }
    return crewSlotsApi.packageDay.getAll(packageId) as Promise<PackageCrewSlotRecord[]>;
}

export async function replaceDayGearWithPreset(
    packageId: number,
    dayId: number,
    preset: EquipmentPreset,
): Promise<PackageCrewSlotRecord[]> {
    const existing = await crewSlotsApi.packageDay.getAll(packageId) as PackageCrewSlotRecord[];
    const current = existing.filter((slot) => onDay(slot, dayId));
    const gearBySlot = new Map<number, Array<{ equipment_id: number; is_primary: boolean }>>();
    for (const presetSlot of [...preset.slots].sort((a, b) => a.order_index - b.order_index)) {
        if (!presetSlot.equipment_id) continue;
        const target = current.find((slot) =>
            (presetSlot.job_role_id != null && slot.job_role_id === presetSlot.job_role_id)
            || (presetSlot.crew_id != null && slot.crew_id === presetSlot.crew_id),
        ) ?? current[0];
        if (!target) continue;
        const list = gearBySlot.get(target.id) ?? [];
        if (list.some((item) => item.equipment_id === presetSlot.equipment_id)) continue;
        list.push({ equipment_id: presetSlot.equipment_id, is_primary: list.length === 0 });
        gearBySlot.set(target.id, list);
    }
    for (const slot of current) {
        await crewSlotsApi.packageDay.setEquipment(slot.id, gearBySlot.get(slot.id) ?? []);
    }
    return crewSlotsApi.packageDay.getAll(packageId) as Promise<PackageCrewSlotRecord[]>;
}
