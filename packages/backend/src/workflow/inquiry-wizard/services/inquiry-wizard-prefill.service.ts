import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { slotTextFromWizard } from '../../inquiries/wizard-response-facts';

@Injectable()
export class InquiryWizardPrefillService {
    constructor(
        private readonly prisma: PrismaService,
    ) {}

    async prefillLocationSlots(
        inquiryId: number,
        responses: Record<string, unknown>,
        _brandId: number,
    ): Promise<void> {
        const slots = await this.prisma.projectLocationSlot.findMany({
            where: { inquiry_id: inquiryId, name: null, location_id: null },
            include: {
                activity_assignments: {
                    include: { project_activity: { select: { name: true } } },
                },
            },
        });

        if (slots.length === 0) return;

        for (const slot of slots) {
            const assignedNames = slot.activity_assignments
                .map((a) => a.project_activity?.name ?? '')
                .filter(Boolean);
            const place = slotTextFromWizard(responses, assignedNames);
            if (!place) continue;
            await this.prisma.projectLocationSlot.update({
                where: { id: slot.id },
                data: {
                    name: place.name,
                    ...(place.address ? { address: place.address } : {}),
                },
            });
        }
    }

    async prefillSubjectNames(
        inquiryId: number,
        responses: Record<string, unknown>,
        contactFullName: string,
    ): Promise<void> {
        const contactRole = ((responses['contact_role'] as string | undefined) ?? '').toLowerCase().trim();
        const coupleType = ((responses['couple_type'] as string | undefined) ?? '').toLowerCase().trim();

        // Compose partner name from split fields, with legacy fallback
        const partnerFirst = ((responses['partner_first_name'] as string | undefined) ?? '').trim();
        const partnerLast = ((responses['partner_last_name'] as string | undefined) ?? '').trim();
        const partnerName = [partnerFirst, partnerLast].filter(Boolean).join(' ')
            || ((responses['partner_name'] as string | undefined) ?? '').trim();

        const subjects = await this.prisma.projectDaySubject.findMany({
            where: { inquiry_id: inquiryId, real_name: null },
            orderBy: { order_index: 'asc' },
        });
        if (subjects.length === 0) return;

        // Build a name map: subjectNameLower → real_name
        const nameMap = new Map<string, string>();

        if (contactRole === 'other') {
            // "Other" path: fill from explicit bride/groom name fields
            this._mapOtherPathNames(responses, coupleType, nameMap);
        } else if (contactRole === 'bride' || contactRole === 'groom') {
            // Bride/Groom path: contact fills their role, partner fills the other
            if (contactFullName) {
                nameMap.set(contactRole, contactFullName);
            }
            if (partnerName) {
                const partnerRole = ((responses['partner_role'] as string | undefined) ?? '').toLowerCase().trim();
                if (partnerRole) {
                    nameMap.set(partnerRole, partnerName);
                }
            }
        }

        if (nameMap.size === 0) return;

        for (const subject of subjects) {
            const subjectNameLower = subject.name.toLowerCase().trim();

            // Only exact match — "Bride" maps to "bride", "Groom 2" maps to "groom 2".
            // We intentionally skip partial matches so "Father of Bride"/"Bridesmaids" etc.
            // don't incorrectly get the Bride's real name.
            const realName = nameMap.get(subjectNameLower) ?? null;

            if (realName) {
                await this.prisma.projectDaySubject.update({
                    where: { id: subject.id },
                    data: { real_name: realName },
                });
            }
        }
    }

    /**
     * Build name map for the "Other" role path (e.g. Mother of the Bride filling in).
     * Uses explicit bride/groom name fields from the BrideGroomNamesStep.
     */
    private _mapOtherPathNames(
        responses: Record<string, unknown>,
        coupleType: string,
        nameMap: Map<string, string>,
    ): void {
        const compose = (firstKey: string, lastKey: string): string =>
            [responses[firstKey], responses[lastKey]]
                .map((v) => ((v as string | undefined) ?? '').trim())
                .filter(Boolean)
                .join(' ');

        if (coupleType === 'bride_groom' || !coupleType) {
            const brideName = compose('bride_first_name', 'bride_last_name');
            const groomName = compose('groom_first_name', 'groom_last_name');
            if (brideName) nameMap.set('bride', brideName);
            if (groomName) nameMap.set('groom', groomName);
        } else if (coupleType === 'bride_bride') {
            const bride1 = compose('bride_first_name', 'bride_last_name');
            const bride2 = compose('bride2_first_name', 'bride2_last_name');
            if (bride1) nameMap.set('bride', bride1);
            if (bride2) nameMap.set('bride 2', bride2);
        } else if (coupleType === 'groom_groom') {
            const groom1 = compose('groom_first_name', 'groom_last_name');
            const groom2 = compose('groom2_first_name', 'groom2_last_name');
            if (groom1) nameMap.set('groom', groom1);
            if (groom2) nameMap.set('groom 2', groom2);
        }
    }

}
