import { CalendarEventsService } from './calendar-events.service';

describe('discovery call calendar events', () => {
  const discovery = {
    id: 15,
    event_type: 'DISCOVERY_CALL',
    inquiry_id: 298,
    inquiry: { status: 'Booked' },
  };

  function service() {
    const setAutoSubtaskStatus = jest.fn().mockResolvedValue([]);
    const prisma = {
      calendar_events: {
        findUnique: jest.fn().mockResolvedValue(discovery),
        delete: jest.fn().mockResolvedValue(discovery),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn().mockResolvedValue({ ...discovery, start_time: new Date('2026-11-12T10:00:00.000Z') }),
      },
      inquiries: { update: jest.fn() },
    };
    return {
      setAutoSubtaskStatus,
      prisma,
      events: new CalendarEventsService(prisma as never, { setAutoSubtaskStatus } as never, {} as never),
    };
  }

  it('reopens the discovery task when the last call is cancelled and leaves the booking booked', async () => {
    const { events, setAutoSubtaskStatus, prisma } = service();

    await events.deleteEvent(15);

    expect(setAutoSubtaskStatus).toHaveBeenCalledWith(298, 'schedule_discovery_call', false);
    expect(prisma.inquiries.update).not.toHaveBeenCalled();
  });

  it('keeps the discovery task complete when another call remains', async () => {
    const { events, setAutoSubtaskStatus, prisma } = service();
    prisma.calendar_events.count.mockResolvedValue(1);

    await events.deleteEvent(15);

    expect(setAutoSubtaskStatus).not.toHaveBeenCalled();
  });

  it('completes the discovery schedule task when a discovery call is booked', async () => {
    const setAutoSubtaskStatus = jest.fn().mockResolvedValue([]);
    const created = {
      id: 99,
      event_type: 'DISCOVERY_CALL',
      inquiry_id: 463,
      start_time: new Date('2026-11-20T10:00:00.000Z'),
      end_time: new Date('2026-11-20T10:20:00.000Z'),
    };
    const prisma = {
      calendar_events: {
        create: jest.fn().mockResolvedValue(created),
      },
      crew: {
        findUnique: jest.fn().mockResolvedValue({ contact: { brand_id: 1 } }),
      },
    };
    const events = new CalendarEventsService(
      prisma as never,
      { setAutoSubtaskStatus } as never,
      { getMeetingSettings: jest.fn().mockResolvedValue({ google_meet_link: null }) } as never,
    );

    await events.createEvent({
      title: 'Casey - Discovery Call',
      start_time: '2026-11-20T10:00:00.000Z',
      end_time: '2026-11-20T10:20:00.000Z',
      event_type: 'DISCOVERY_CALL',
      crew_id: 1,
      inquiry_id: 463,
      is_confirmed: true,
    } as never);

    expect(setAutoSubtaskStatus).toHaveBeenCalledWith(463, 'schedule_discovery_call', true);
  });

  it('stores an outcome without reopening or completing the schedule task', async () => {
    const { events, setAutoSubtaskStatus, prisma } = service();
    prisma.calendar_events.findUnique.mockResolvedValue({
      ...discovery,
      inquiry_id: 595,
      outcome_notes: null,
    });
    prisma.calendar_events.update.mockResolvedValue({
      id: 15,
      outcome_notes: 'Proceed to estimate',
      is_confirmed: true,
    });

    await events.updateEvent(15, { outcome_notes: 'Proceed to estimate' });

    expect(prisma.calendar_events.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 15 },
      data: { outcome_notes: 'Proceed to estimate' },
    }));
    expect(setAutoSubtaskStatus).not.toHaveBeenCalled();
    expect(prisma.inquiries.update).not.toHaveBeenCalled();
  });
});
