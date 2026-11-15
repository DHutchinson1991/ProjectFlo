import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const pkg = await prisma.service_packages.findUnique({
  where: { id: 595 },
  select: { id: true, name: true, contents: true },
});
const activities = await prisma.packageActivity.findMany({
  where: { package_id: 595 },
  orderBy: { order_index: 'asc' },
  select: {
    id: true,
    name: true,
    coverage_slots: true,
    moments: { orderBy: { order_index: 'asc' }, select: { id: true, name: true, coverage_mode: true, custom_coverage_slots: true, removed_at: true } },
  },
});
const contents = pkg?.contents && typeof pkg.contents === 'object' ? pkg.contents : {};
console.log(JSON.stringify({
  dayEquipmentKeys: Object.keys(contents.day_equipment || {}),
  dayEquipment: contents.day_equipment || null,
  activities: activities.map((activity) => ({
    id: activity.id,
    name: activity.name,
    coverage: activity.coverage_slots,
    moments: activity.moments.map((moment) => moment.name),
  })),
}, null, 2));
await prisma.$disconnect();
