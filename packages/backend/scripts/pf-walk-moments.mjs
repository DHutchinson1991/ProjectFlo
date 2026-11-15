import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const moments = await prisma.packageActivityMoment.findMany({
  where: { package_activity_id: { in: [433, 435] } },
  select: { id: true, name: true, coverage_mode: true, custom_coverage_slots: true, package_activity: { select: { name: true, coverage_slots: true } } },
  orderBy: [{ package_activity_id: 'asc' }, { order_index: 'asc' }],
});
console.log(JSON.stringify(moments.map((moment) => ({
  id: moment.id,
  activity: moment.package_activity.name,
  activityCoverage: moment.package_activity.coverage_slots,
  name: moment.name,
  mode: moment.coverage_mode,
  custom: moment.custom_coverage_slots,
})), null, 2));
await prisma.$disconnect();
