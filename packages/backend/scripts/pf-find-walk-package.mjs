import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const rows = await prisma.service_packages.findMany({
  where: { name: { startsWith: 'PF coverage walk' } },
  select: { id: true, name: true, is_active: true },
  orderBy: { id: 'desc' },
});
console.log(JSON.stringify(rows));
await prisma.$disconnect();
