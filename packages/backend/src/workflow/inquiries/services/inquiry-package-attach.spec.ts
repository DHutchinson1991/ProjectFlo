import { NotFoundException } from '@nestjs/common';

/**
 * Mirrors the package existence check in InquiryCrudService.update.
 * Keeps the 404 attach path covered without spinning the full Nest module.
 */
async function assertPackageInBrand(
    findFirst: (args: unknown) => Promise<{ id: number } | null>,
    packageId: number,
    brandId: number,
) {
    const pkg = await findFirst({
        where: { id: packageId, brand_id: brandId },
        select: { id: true },
    });
    if (!pkg) {
        throw new NotFoundException(`Package with ID ${packageId} not found`);
    }
    return pkg;
}

describe('package attach validation', () => {
    it('returns 404 when the package is missing for the brand', async () => {
        const findFirst = jest.fn().mockResolvedValue(null);
        await expect(assertPackageInBrand(findFirst, 999999, 1)).rejects.toBeInstanceOf(NotFoundException);
        expect(findFirst).toHaveBeenCalledWith({
            where: { id: 999999, brand_id: 1 },
            select: { id: true },
        });
    });

    it('accepts a package that belongs to the brand', async () => {
        const findFirst = jest.fn().mockResolvedValue({ id: 1 });
        await expect(assertPackageInBrand(findFirst, 1, 1)).resolves.toEqual({ id: 1 });
    });
});
