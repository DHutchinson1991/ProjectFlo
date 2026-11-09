import { CalendarDiscoveryService } from './calendar-discovery.service';
import { zonedWallTimeToUtc } from './zoned-wall-time';

const MEETING_SETTINGS = {
    duration_minutes: 20,
    description: 'Intro call',
    available_days: [1, 2, 3, 4, 5],
    available_from: '09:00',
    available_to: '17:00',
    google_meet_link: 'https://meet.google.com/moonrise',
};

function buildService(crewIds: number[] = [7]) {
    const findMany = jest.fn().mockResolvedValue([]);
    const findFirst = jest.fn().mockResolvedValue(null);
    const createEvent = jest.fn().mockResolvedValue({ id: 42 });
    const service = new CalendarDiscoveryService(
        {
            brands: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Europe/London' }) },
            brandMember: { findMany: jest.fn().mockResolvedValue(crewIds.map((crew_id) => ({ crew_id }))) },
            calendar_events: { findMany, findFirst },
        } as never,
        { getMeetingSettings: jest.fn().mockResolvedValue(MEETING_SETTINGS) } as never,
        { createEvent } as never,
    );
    return { service, findMany, createEvent };
}

describe('discovery call timezone', () => {
    it('keeps a winter London slot at 10:00 UTC and a summer slot at 09:00 UTC', () => {
        expect(zonedWallTimeToUtc('2026-11-10', '10:00', 'Europe/London').toISOString())
            .toBe('2026-11-10T10:00:00.000Z');
        expect(zonedWallTimeToUtc('2026-07-07', '10:00', 'Europe/London').toISOString())
            .toBe('2026-07-07T09:00:00.000Z');
    });
});

describe('CalendarDiscoveryService.claimDiscoveryCall', () => {
    const request = {
        brandId: 4,
        inquiryId: 9,
        date: '2026-11-10',
        time: '10:00',
        method: 'Video Call',
        contactName: 'Ada Lovelace',
    };

    it('holds a free slot for the crew who is free, then reports that time as busy', async () => {
        const { service, findMany, createEvent } = buildService();

        const held = await service.claimDiscoveryCall(request);

        expect(held).toEqual({ held: true, eventId: 42 });
        expect(createEvent).toHaveBeenCalledWith(expect.objectContaining({
            title: 'Ada Lovelace - Discovery Call',
            crew_id: 7,
            inquiry_id: 9,
            is_confirmed: false,
            event_type: 'DISCOVERY_CALL',
            meeting_type: 'VIDEO_CALL',
            meeting_url: 'https://meet.google.com/moonrise',
            description: 'Intro call',
            start_time: '2026-11-10T10:00:00.000Z',
            end_time: '2026-11-10T10:20:00.000Z',
        }));

        findMany.mockResolvedValue([{
            crew_id: 7,
            start_time: new Date('2026-11-10T10:00:00.000Z'),
            end_time: new Date('2026-11-10T10:20:00.000Z'),
        }]);
        const slots = await service.getDiscoveryCallSlots(4, '2026-11-10');
        expect(slots.slots.find((slot) => slot.time === '10:00')?.available).toBe(false);
        expect(slots.slots.find((slot) => slot.time === '10:20')?.available).toBe(true);
    });

    it('writes no event when the slot is already taken', async () => {
        const { service, findMany, createEvent } = buildService();
        findMany.mockResolvedValue([{
            crew_id: 7,
            start_time: new Date('2026-11-10T10:00:00.000Z'),
            end_time: new Date('2026-11-10T10:20:00.000Z'),
        }]);

        const held = await service.claimDiscoveryCall(request);

        expect(held).toEqual({ held: false, reason: 'taken' });
        expect(createEvent).not.toHaveBeenCalled();
    });

    it('keeps a held discovery time off the list even when another crew is free', async () => {
        const { service, findMany, createEvent } = buildService([7, 8]);
        findMany.mockResolvedValue([{
            crew_id: 7,
            event_type: 'DISCOVERY_CALL',
            start_time: new Date('2026-11-10T10:00:00.000Z'),
            end_time: new Date('2026-11-10T10:20:00.000Z'),
        }]);

        const held = await service.claimDiscoveryCall(request);
        const slots = await service.getDiscoveryCallSlots(4, '2026-11-10');

        expect(held).toEqual({ held: false, reason: 'taken' });
        expect(createEvent).not.toHaveBeenCalled();
        expect(slots.slots.find((slot) => slot.time === '10:00')?.available).toBe(false);
        expect(slots.slots.find((slot) => slot.time === '10:20')?.crew_id).toBe(7);
    });
});
