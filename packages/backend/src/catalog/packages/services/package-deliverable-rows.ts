import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';

export interface PackageDeliverableRow {
  id: number;
  package_id: number;
  name: string;
  price: number;
  order_index: number;
  package_film_id: number | null;
}

/**
 * Copy each linked film into a priced row once. Later deletes stay deleted.
 * Returns the rows that belong in the package total.
 */
export async function ensurePackageDeliverables(
  prisma: PrismaService,
  packageId: number,
): Promise<PackageDeliverableRow[]> {
  await prisma.$transaction(async (tx) => {
    const pkg = await tx.service_packages.findUnique({
      where: { id: packageId },
      select: { deliverables_seeded: true },
    });
    if (!pkg || pkg.deliverables_seeded) return;

    const existing = await tx.packageDeliverable.count({ where: { package_id: packageId } });
    if (existing === 0) {
      const films = await tx.packageFilm.findMany({
        where: { package_id: packageId },
        include: { film: { select: { name: true } } },
        orderBy: { order_index: 'asc' },
      });
      if (films.length > 0) {
        await tx.packageDeliverable.createMany({
          data: films.map((film, index) => ({
            package_id: packageId,
            name: film.film.name,
            price: new Prisma.Decimal(0),
            order_index: index,
            package_film_id: film.id,
          })),
        });
      }
    }

    await tx.service_packages.update({
      where: { id: packageId },
      data: { deliverables_seeded: true },
    });
  });

  const rows = await prisma.packageDeliverable.findMany({
    where: { package_id: packageId },
    orderBy: [{ order_index: 'asc' }, { id: 'asc' }],
  });
  return rows.map(toDeliverableRow);
}

export function toDeliverableRow(row: {
  id: number;
  package_id: number;
  name: string;
  price: Prisma.Decimal | number | string;
  order_index: number;
  package_film_id: number | null;
}): PackageDeliverableRow {
  return {
    id: row.id,
    package_id: row.package_id,
    name: row.name,
    price: Number(row.price),
    order_index: row.order_index,
    package_film_id: row.package_film_id,
  };
}
