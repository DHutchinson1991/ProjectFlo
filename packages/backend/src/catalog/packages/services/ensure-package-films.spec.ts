import {
  ensurePackageFilmsFromContents,
  remapPackageFilmContents,
} from './ensure-package-films';

describe('ensurePackageFilmsFromContents', () => {
  it('creates a PackageFilm and backfills package_film_id when missing', async () => {
    const update = jest.fn().mockResolvedValue({});
    const prisma = {
      service_packages: {
        findUnique: jest.fn().mockResolvedValue({
          id: 67,
          brand_id: 1,
          contents: {
            items: [
              {
                id: 'item-1',
                type: 'film',
                referenceId: 10,
                description: 'Wedding film',
                config: { linked_film_id: 10 },
              },
            ],
          },
        }),
        update,
      },
      film: {
        findFirst: jest.fn().mockResolvedValue({ id: 10 }),
      },
      packageFilm: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: 501 }),
      },
    };

    const result = await ensurePackageFilmsFromContents(prisma as never, 67, { strict: true });

    expect(prisma.packageFilm.create).toHaveBeenCalledWith({
      data: { package_id: 67, film_id: 10, order_index: 0 },
      select: { id: true },
    });
    expect(result.created).toBe(1);
    expect(result.contents.items?.[0].config?.package_film_id).toBe(501);
    expect(update).toHaveBeenCalled();
  });

  it('reuses an existing PackageFilm on a second ensure call', async () => {
    const update = jest.fn().mockResolvedValue({});
    const prisma = {
      service_packages: {
        findUnique: jest.fn().mockResolvedValue({
          id: 67,
          brand_id: 1,
          contents: {
            items: [
              {
                id: 'item-1',
                type: 'film',
                referenceId: 10,
                config: { linked_film_id: 10 },
              },
            ],
          },
        }),
        update,
      },
      film: {
        findFirst: jest.fn().mockResolvedValue({ id: 10 }),
      },
      packageFilm: {
        findFirst: jest.fn().mockResolvedValue({ id: 501 }),
        count: jest.fn(),
        create: jest.fn(),
      },
    };

    const result = await ensurePackageFilmsFromContents(prisma as never, 67, { strict: true });

    expect(prisma.packageFilm.create).not.toHaveBeenCalled();
    expect(result.created).toBe(0);
    expect(result.repaired).toBe(1);
    expect(result.contents.items?.[0].config?.package_film_id).toBe(501);
  });

  it('is a no-op when package_film_id already points at the correct junction', async () => {
    const update = jest.fn();
    const prisma = {
      service_packages: {
        findUnique: jest.fn().mockResolvedValue({
          id: 67,
          brand_id: 1,
          contents: {
            items: [
              {
                id: 'item-1',
                type: 'film',
                referenceId: 10,
                config: { linked_film_id: 10, package_film_id: 501 },
              },
            ],
          },
        }),
        update,
      },
      film: {
        findFirst: jest.fn().mockResolvedValue({ id: 10 }),
      },
      packageFilm: {
        findFirst: jest.fn().mockResolvedValue({ id: 501, film_id: 10 }),
        create: jest.fn(),
      },
    };

    const result = await ensurePackageFilmsFromContents(prisma as never, 67, { strict: true });

    expect(result.created).toBe(0);
    expect(result.repaired).toBe(0);
    expect(update).not.toHaveBeenCalled();
  });

  it('throws in strict mode when a film item has no film id', async () => {
    const prisma = {
      service_packages: {
        findUnique: jest.fn().mockResolvedValue({
          id: 67,
          brand_id: 1,
          contents: { items: [{ id: 'bad', type: 'film', config: {} }] },
        }),
      },
    };

    await expect(
      ensurePackageFilmsFromContents(prisma as never, 67, { strict: true }),
    ).rejects.toThrow(/missing linked_film_id and referenceId/);
  });

  it('skips bad film items when not strict', async () => {
    const prisma = {
      service_packages: {
        findUnique: jest.fn().mockResolvedValue({
          id: 67,
          brand_id: 1,
          contents: { items: [{ id: 'bad', type: 'film', config: {} }] },
        }),
        update: jest.fn(),
      },
    };

    const result = await ensurePackageFilmsFromContents(prisma as never, 67, { strict: false });
    expect(result.skipped).toBe(1);
    expect(result.created).toBe(0);
  });

  it('rejects a film from another brand in strict mode', async () => {
    const prisma = {
      service_packages: {
        findUnique: jest.fn().mockResolvedValue({
          id: 67,
          brand_id: 1,
          contents: {
            items: [
              {
                id: 'cross',
                type: 'film',
                referenceId: 99,
                config: { linked_film_id: 99 },
              },
            ],
          },
        }),
      },
      film: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      packageFilm: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
    };

    await expect(
      ensurePackageFilmsFromContents(prisma as never, 67, { strict: true }),
    ).rejects.toThrow(/missing or outside this brand/);
    expect(prisma.film.findFirst).toHaveBeenCalledWith({
      where: { id: 99, brand_id: 1 },
      select: { id: true },
    });
    expect(prisma.packageFilm.create).not.toHaveBeenCalled();
  });
});

describe('remapPackageFilmContents', () => {
  it('rewrites package_film_id values using the duplicate film map', () => {
    const remapped = remapPackageFilmContents(
      {
        items: [
          { id: 'a', type: 'film', config: { package_film_id: 11 } },
          { id: 'b', type: 'service', description: 'Album' },
        ],
      },
      new Map([[11, 99]]),
    );

    expect(remapped.items?.[0].config?.package_film_id).toBe(99);
    expect(remapped.items?.[1]).toMatchObject({ type: 'service' });
  });
});
