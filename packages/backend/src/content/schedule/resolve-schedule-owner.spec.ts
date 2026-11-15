import { resolveReadableScheduleOwner } from './resolve-schedule-owner';

describe('readable schedule owner', () => {
  it('follows the booked project after the inquiry no longer owns the days', async () => {
    const prisma = {
      projectEventDay: { count: jest.fn().mockResolvedValue(0) },
      projects: { findFirst: jest.fn().mockResolvedValue({ id: 133 }) },
    };

    await expect(resolveReadableScheduleOwner(prisma as never, { inquiry_id: 298 }))
      .resolves.toEqual({ project_id: 133 });
  });

  it('keeps the inquiry when it still owns the schedule', async () => {
    const prisma = {
      projectEventDay: { count: jest.fn().mockResolvedValue(12) },
      projects: { findFirst: jest.fn() },
    };

    await expect(resolveReadableScheduleOwner(prisma as never, { inquiry_id: 298 }))
      .resolves.toEqual({ inquiry_id: 298 });
    expect(prisma.projects.findFirst).not.toHaveBeenCalled();
  });
});