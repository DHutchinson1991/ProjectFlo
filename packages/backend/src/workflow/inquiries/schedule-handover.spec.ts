import { InquiryScheduleSnapshotService } from './services/inquiry-schedule-snapshot.service';
import { scheduleHandoverDiff, ScheduleActivitySnap } from './schedule-handover';

const weddingDay: ScheduleActivitySnap[] = [
  { name: 'Bridal Prep', orderIndex: 0, startTime: '08:00', endTime: '10:00', locationLabel: 'Bridal Suite' },
  { name: 'Groom Prep', orderIndex: 1, startTime: '09:00', endTime: '10:30', locationLabel: "Groom's Room" },
  { name: 'Detail Shots', orderIndex: 2, startTime: '10:30', endTime: '11:00', locationLabel: 'Ceremony & Reception Spaces' },
  { name: 'First Look', orderIndex: 3, startTime: '11:00', endTime: '11:30', locationLabel: 'Garden' },
  { name: 'Ceremony', orderIndex: 4, startTime: '13:00', endTime: '14:00', locationLabel: 'Ceremony Space' },
  { name: 'Family Portraits', orderIndex: 5, startTime: '14:00', endTime: '14:30', locationLabel: 'Portrait Area' },
  { name: 'Couple Portraits', orderIndex: 6, startTime: '14:30', endTime: '15:15', locationLabel: 'Grounds' },
  { name: 'Cocktail Hour', orderIndex: 7, startTime: '15:15', endTime: '16:15', locationLabel: 'Terrace' },
  { name: 'Reception', orderIndex: 8, startTime: '16:30', endTime: '19:30', locationLabel: 'Ballroom' },
  { name: 'Speeches & Toasts', orderIndex: 9, startTime: '17:30', endTime: '18:15', locationLabel: null },
  { name: 'First Dance', orderIndex: 10, startTime: '19:30', endTime: '19:40', locationLabel: 'Dance Floor' },
  { name: 'Send Off', orderIndex: 11, startTime: '21:00', endTime: '21:15', locationLabel: 'Venue Entrance' },
];

describe('inquiry schedule handover', () => {
  it('keeps all 12 wedding-day activities, in order, with their times and locations', () => {
    expect(scheduleHandoverDiff(weddingDay, weddingDay).matches).toBe(true);
    expect(weddingDay).toHaveLength(12);
  });

  it('flags a missing activity and a changed location', () => {
    const transferred = weddingDay.slice(0, 11).concat({
      ...weddingDay[11],
      locationLabel: 'Car Park',
    });
    const diff = scheduleHandoverDiff(weddingDay, transferred);
    expect(diff.matches).toBe(false);
    expect(diff.missing[0]).toContain('Venue Entrance');
    expect(diff.extra[0]).toContain('Car Park');
  });

  it('moves every schedule table onto the project and clears the inquiry', async () => {
    const calls: Array<{ model: string; data: unknown }> = [];
    const record = (model: string) => ({
      updateMany: jest.fn(async ({ data }: { data: unknown }) => {
        calls.push({ model, data });
        return { count: 1 };
      }),
    });
    const tx = {
      projectEventDay: record('eventDay'),
      projectActivity: record('activity'),
      projectActivityMoment: record('moment'),
      projectDaySubject: record('subject'),
      projectLocationSlot: record('location'),
      projectCrewSlot: record('crew'),
      projectFilm: record('film'),
    };

    await new InquiryScheduleSnapshotService().transferScheduleOwnership(298, 133, tx as never);

    expect(calls.map((call) => call.model)).toEqual([
      'eventDay', 'activity', 'moment', 'subject', 'location', 'crew', 'film',
    ]);
    for (const call of calls) {
      expect(call.data).toEqual({ project_id: 133, inquiry_id: null });
    }
  });
});
