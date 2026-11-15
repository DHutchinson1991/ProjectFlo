import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const days = await prisma.packageEventDay.findMany({
  where: { package_id: 595 },
  select: { id: true, event_day_template_id: true, order_index: true },
});
console.log(JSON.stringify(days));
await prisma.$disconnect();
