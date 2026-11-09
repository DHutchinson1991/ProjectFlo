import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { BrandsService } from '../../../platform/brands/brands.service';
import { CalendarEventType, MeetingType } from '../dto/calendar-enums.dto';
import { CalendarEventsService } from './calendar-events.service';
import { formatWallTime, safeTimeZone, weekdayInTimeZone, zonedWallTimeToUtc } from './zoned-wall-time';

export interface ClaimDiscoveryCallInput {
    brandId: number;
    inquiryId: number;
    date: string;
    time: string;
    method?: string;
    contactName?: string;
}

export interface ClaimDiscoveryCallResult {
    held: boolean;
    eventId?: number;
    reason?: 'invalid_slot' | 'not_available_day' | 'no_crew' | 'taken';
}

type SlotWindow = {
    timeZone: string;
    duration: number;
    description: string;
    meetLink: string;
    crewIds: number[];
    dayStart: Date;
    dayEnd: Date;
};

type UnavailableWindow = { unavailable_reason: 'invalid_date' | 'not_available_day' | 'no_crew' };

@Injectable()
export class CalendarDiscoveryService {
    constructor(
        private prisma: PrismaService,
        private brandsService: BrandsService,
        private eventsService: CalendarEventsService,
    ) { }

    /**
     * Get available discovery-call time slots for a given brand + date.
     * Hours and gaps are evaluated in the brand timezone.
     */
    async getDiscoveryCallSlots(brandId: number, date: string): Promise<{
        date: string;
        duration_minutes?: number;
        unavailable_reason?: string;
        slots: { time: string; available: boolean; crew_id?: number }[];
    }> {
        const window = await this.loadWindow(brandId, date);
        if ('unavailable_reason' in window) {
            const reason = window.unavailable_reason === 'invalid_date' ? 'not_available_day' : window.unavailable_reason;
            return { date, slots: [], unavailable_reason: reason };
        }

        const slots = await this.buildSlots(window);
        return { date, duration_minutes: window.duration, slots };
    }

    /**
     * Hold the couple's requested slot on the calendar. The crew id is chosen
     * here from who is actually free. A taken slot does not throw.
     */
    async claimDiscoveryCall(input: ClaimDiscoveryCallInput): Promise<ClaimDiscoveryCallResult> {
        const time = normalizeTime(input.time);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !time) {
            return { held: false, reason: 'invalid_slot' };
        }

        const existing = await this.prisma.calendar_events.findFirst({
            where: { inquiry_id: input.inquiryId, event_type: 'DISCOVERY_CALL' },
            select: { id: true },
        });
        if (existing) return { held: true, eventId: existing.id };

        const window = await this.loadWindow(input.brandId, input.date);
        if ('unavailable_reason' in window) {
            return {
                held: false,
                reason: window.unavailable_reason === 'invalid_date' ? 'invalid_slot' : window.unavailable_reason,
            };
        }

        const slots = await this.buildSlots(window);
        const match = slots.find((slot) => slot.time === time && slot.available && slot.crew_id);
        if (!match?.crew_id) return { held: false, reason: 'taken' };

        const start = zonedWallTimeToUtc(input.date, time, window.timeZone);
        const end = new Date(start.getTime() + window.duration * 60_000);
        const contactName = input.contactName?.trim();
        const event = await this.eventsService.createEvent({
            title: contactName ? `${contactName} - Discovery Call` : 'Discovery Call',
            description: window.description || undefined,
            start_time: start.toISOString(),
            end_time: end.toISOString(),
            event_type: CalendarEventType.DISCOVERY_CALL,
            meeting_type: meetingTypeFromMethod(input.method),
            meeting_url: window.meetLink || undefined,
            inquiry_id: input.inquiryId,
            crew_id: match.crew_id,
            is_confirmed: false,
        });

        return { held: true, eventId: event.id };
    }

    private async loadWindow(brandId: number, date: string): Promise<SlotWindow | UnavailableWindow> {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { unavailable_reason: 'invalid_date' };

        const [settings, brand] = await Promise.all([
            this.brandsService.getMeetingSettings(brandId),
            this.prisma.brands.findUnique({
                where: { id: brandId },
                select: { timezone: true },
            }),
        ]);
        const timeZone = safeTimeZone(brand?.timezone);
        const from = normalizeTime(settings.available_from);
        const to = normalizeTime(settings.available_to);
        if (!from || !to) return { unavailable_reason: 'invalid_date' };

        const noon = zonedWallTimeToUtc(date, '12:00', timeZone);
        if (!settings.available_days.includes(weekdayInTimeZone(noon, timeZone))) {
            return { unavailable_reason: 'not_available_day' };
        }

        const brandMembers = await this.prisma.brandMember.findMany({
            where: { brand_id: brandId, is_active: true },
            select: { crew_id: true },
        });
        const crewIds = brandMembers.map((member) => member.crew_id);
        if (crewIds.length === 0) return { unavailable_reason: 'no_crew' };

        return {
            timeZone,
            duration: settings.duration_minutes || 20,
            description: settings.description ?? '',
            meetLink: settings.google_meet_link ?? '',
            crewIds,
            dayStart: zonedWallTimeToUtc(date, from, timeZone),
            dayEnd: zonedWallTimeToUtc(date, to, timeZone),
        };
    }

    private async buildSlots(window: SlotWindow) {
        const existingEvents = await this.prisma.calendar_events.findMany({
            where: {
                crew_id: { in: window.crewIds },
                start_time: { lt: window.dayEnd },
                end_time: { gt: window.dayStart },
            },
            select: { crew_id: true, start_time: true, end_time: true, event_type: true },
        });

        const busyMap = new Map<number, { start: Date; end: Date }[]>();
        for (const crewId of window.crewIds) busyMap.set(crewId, []);
        for (const event of existingEvents) {
            if (event.crew_id == null) continue;
            busyMap.get(event.crew_id)?.push({ start: event.start_time, end: event.end_time });
        }

        const slots: { time: string; available: boolean; crew_id?: number }[] = [];
        let cursor = new Date(window.dayStart);
        while (cursor.getTime() + window.duration * 60_000 <= window.dayEnd.getTime()) {
            const slotStart = new Date(cursor);
            const slotEnd = new Date(cursor.getTime() + window.duration * 60_000);
            const time = formatWallTime(slotStart, window.timeZone);
            const discoveryTaken = existingEvents.some((event) =>
                event.event_type === 'DISCOVERY_CALL'
                && slotStart < event.end_time
                && slotEnd > event.start_time,
            );
            if (discoveryTaken) {
                slots.push({ time, available: false });
                cursor = slotEnd;
                continue;
            }
            let availableCrew: number | undefined;
            for (const crewId of window.crewIds) {
                const busy = busyMap.get(crewId) || [];
                const conflict = busy.some((block) => slotStart < block.end && slotEnd > block.start);
                if (!conflict) {
                    availableCrew = crewId;
                    break;
                }
            }
            slots.push({
                time,
                available: availableCrew !== undefined,
                crew_id: availableCrew,
            });
            cursor = slotEnd;
        }
        return slots;
    }
}

function normalizeTime(time: string | null | undefined): string | null {
    const match = /^(\d{1,2}):(\d{2})$/.exec((time ?? '').trim());
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return null;
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function meetingTypeFromMethod(method?: string): MeetingType | undefined {
    const lower = (method ?? '').toLowerCase();
    if (lower.includes('video')) return MeetingType.VIDEO_CALL;
    if (lower.includes('phone')) return MeetingType.PHONE_CALL;
    if (lower.includes('person')) return MeetingType.IN_PERSON;
    return undefined;
}
