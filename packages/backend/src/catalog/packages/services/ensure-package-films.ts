import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';

export type PackageContentsFilmItem = {
  id?: string;
  type: string;
  referenceId?: number | null;
  description?: string;
  price?: number;
  config?: {
    linked_film_id?: number | null;
    template_film_id?: number | null;
    package_film_id?: number | null;
    [key: string]: unknown;
  };
};

export type PackageContentsShape = {
  items?: PackageContentsFilmItem[];
  [key: string]: unknown;
};

export type EnsurePackageFilmsResult = {
  contents: PackageContentsShape;
  created: number;
  repaired: number;
  skipped: number;
};

type PrismaClientLike = PrismaService | Prisma.TransactionClient;

function asContents(value: Prisma.JsonValue | null | undefined): PackageContentsShape {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { items: [] };
  }
  const record = value as PackageContentsShape;
  return {
    ...record,
    items: Array.isArray(record.items) ? [...record.items] : [],
  };
}

function resolveFilmId(item: PackageContentsFilmItem): number | null {
  const linked = item.config?.linked_film_id;
  if (typeof linked === 'number' && Number.isFinite(linked) && linked > 0) {
    return linked;
  }
  const reference = item.referenceId;
  if (typeof reference === 'number' && Number.isFinite(reference) && reference > 0) {
    return reference;
  }
  return null;
}

/**
 * Ensure every catalogue film content item has a PackageFilm junction and
 * config.package_film_id. Idempotent. Prefer linked_film_id, then referenceId.
 */
export async function ensurePackageFilmsFromContents(
  prisma: PrismaClientLike,
  packageId: number,
  options?: { strict?: boolean },
): Promise<EnsurePackageFilmsResult> {
  const strict = options?.strict === true;

  const pkg = await prisma.service_packages.findUnique({
    where: { id: packageId },
    select: { id: true, brand_id: true, contents: true },
  });
  if (!pkg) {
    throw new Error(`Package ${packageId} not found`);
  }

  const contents = asContents(pkg.contents as Prisma.JsonValue);
  const items = contents.items ?? [];
  let created = 0;
  let repaired = 0;
  let skipped = 0;
  let changed = false;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.type !== 'film') continue;

    const filmId = resolveFilmId(item);
    if (filmId == null) {
      if (strict) {
        throw new Error(
          `Package ${packageId} film item is missing linked_film_id and referenceId`,
        );
      }
      skipped += 1;
      continue;
    }

    const film = await prisma.film.findFirst({
      where: { id: filmId, brand_id: pkg.brand_id },
      select: { id: true },
    });
    if (!film) {
      if (strict) {
        throw new Error(
          `Package ${packageId} film item references film ${filmId} which is missing or outside this brand`,
        );
      }
      skipped += 1;
      continue;
    }

    let packageFilmId =
      typeof item.config?.package_film_id === 'number' ? item.config.package_film_id : null;

    if (packageFilmId != null) {
      const existingById = await prisma.packageFilm.findFirst({
        where: { id: packageFilmId, package_id: packageId },
        select: { id: true, film_id: true },
      });
      if (existingById && existingById.film_id === filmId) {
        continue;
      }
      packageFilmId = null;
    }

    let packageFilm = await prisma.packageFilm.findFirst({
      where: { package_id: packageId, film_id: filmId },
      select: { id: true },
    });

    if (!packageFilm) {
      const filmCount = await prisma.packageFilm.count({ where: { package_id: packageId } });
      packageFilm = await prisma.packageFilm.create({
        data: {
          package_id: packageId,
          film_id: filmId,
          order_index: filmCount,
        },
        select: { id: true },
      });
      created += 1;
    } else {
      repaired += 1;
    }

    items[i] = {
      ...item,
      referenceId: item.referenceId ?? filmId,
      config: {
        ...item.config,
        linked_film_id: item.config?.linked_film_id ?? filmId,
        package_film_id: packageFilm.id,
      },
    };
    changed = true;
  }

  const nextContents: PackageContentsShape = { ...contents, items };

  if (changed) {
    await prisma.service_packages.update({
      where: { id: packageId },
      data: { contents: nextContents as Prisma.InputJsonValue },
    });
  }

  return { contents: nextContents, created, repaired, skipped };
}

/**
 * Remap film junction ids inside package contents after package duplicate.
 */
export function remapPackageFilmContents(
  contents: Prisma.JsonValue | null | undefined,
  filmMap: Map<number, number>,
): PackageContentsShape {
  const shaped = asContents(contents);
  const items = (shaped.items ?? []).map((item) => {
    if (item.type !== 'film') return item;
    const oldId = item.config?.package_film_id;
    if (typeof oldId !== 'number') return item;
    const mapped = filmMap.get(oldId);
    if (mapped == null) return item;
    return {
      ...item,
      config: {
        ...item.config,
        package_film_id: mapped,
      },
    };
  });
  return { ...shaped, items };
}
