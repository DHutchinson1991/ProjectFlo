import { brandsApi } from "@/features/platform/brand/api";
import type { Brand, BrandMember } from "@/features/platform/brand/types";
import { getBrandId, setBrandId } from "@/shared/api/client";
import { unwrapList } from "@/shared/api/client/unwrap-list";

export const NO_BRAND_ACCESS_MESSAGE = "No brand is available for this account.";

export function pickDefaultBrand(brands: Brand[]): Brand {
    return (
        brands.find(
            (brand) =>
                /moonrise/i.test(brand.name ?? "") ||
                /moonrise/i.test(brand.display_name ?? ""),
        ) ?? brands[0]
    );
}

export function readStoredBrandId(): number | null {
    const raw = getBrandId();
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Keep a stored brand the user can still access.
 * Otherwise prefer Moonrise, then the first brand in the list.
 */
export function resolveActiveBrand(brands: Brand[], storedId: number | null): Brand {
    if (brands.length === 0) {
        throw new Error(NO_BRAND_ACCESS_MESSAGE);
    }

    if (storedId != null) {
        const stored = brands.find((brand) => brand.id === storedId);
        if (stored) return stored;
    }

    return pickDefaultBrand(brands);
}

export function brandsFromMembers(members: BrandMember[]): Brand[] {
    return members.flatMap((member) => (member?.brand ? [member.brand] : []));
}

/** Fetch this user's brands and persist the resolved id before any studio page renders. */
export async function ensureBrandContext(userId: number): Promise<Brand> {
    const response = await brandsApi.getBrandMembers(userId);
    const brands = brandsFromMembers(unwrapList<BrandMember>(response));
    const brand = resolveActiveBrand(brands, readStoredBrandId());
    setBrandId(brand.id);
    return brand;
}
