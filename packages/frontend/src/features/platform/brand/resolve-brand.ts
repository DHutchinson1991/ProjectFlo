import type { QueryClient } from "@tanstack/react-query";
import { brandsApi } from "@/features/platform/brand/api";
import { brandKeys } from "@/features/platform/brand/constants/query-keys";
import type { Brand, BrandMember } from "@/features/platform/brand/types";
import { getBrandId, setBrandId } from "@/shared/api/client";
import { unwrapList } from "@/shared/api/client/unwrap-list";

export const NO_BRAND_ACCESS_MESSAGE = "No brand is available for this account.";

const BRAND_SNAPSHOT_KEY = "projectflo_current_brand_snapshot";

export type BrandSnapshot = Pick<Brand, "id" | "name"> &
    Partial<Pick<Brand, "display_name" | "logo_url" | "timezone" | "currency">>;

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

export function readBrandSnapshot(): BrandSnapshot | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = localStorage.getItem(BRAND_SNAPSHOT_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as BrandSnapshot;
        if (typeof parsed?.id !== "number" || typeof parsed?.name !== "string") {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export function writeBrandSnapshot(brand: Brand | BrandSnapshot | null): void {
    if (typeof window === "undefined") return;
    if (!brand) {
        localStorage.removeItem(BRAND_SNAPSHOT_KEY);
        return;
    }
    const snapshot: BrandSnapshot = {
        id: brand.id,
        name: brand.name,
        display_name: brand.display_name,
        logo_url: "logo_url" in brand ? brand.logo_url : undefined,
        timezone: "timezone" in brand ? brand.timezone : undefined,
        currency: "currency" in brand ? brand.currency : undefined,
    };
    localStorage.setItem(BRAND_SNAPSHOT_KEY, JSON.stringify(snapshot));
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

/** Build a Brand-shaped object from a snapshot for optimistic chrome paint. */
export function brandFromSnapshot(snapshot: BrandSnapshot): Brand {
    return {
        id: snapshot.id,
        name: snapshot.name,
        display_name: snapshot.display_name,
        logo_url: snapshot.logo_url,
        timezone: snapshot.timezone ?? "UTC",
        currency: snapshot.currency ?? "GBP",
        country: "GB",
        is_active: true,
        created_at: "",
        updated_at: "",
    };
}

export interface EnsureBrandContextResult {
    brand: Brand;
    members: BrandMember[];
}

/** Fetch this user's brands and persist the resolved id + snapshot before any studio page renders. */
export async function ensureBrandContext(userId: number): Promise<EnsureBrandContextResult> {
    const response = await brandsApi.getBrandMembers(userId);
    const members = unwrapList<BrandMember>(response);
    const brands = brandsFromMembers(members);
    const brand = resolveActiveBrand(brands, readStoredBrandId());
    setBrandId(brand.id);
    writeBrandSnapshot(brand);
    return { brand, members };
}

/** Seed the BrandMembers query so BrandProvider does not cold-fetch after auth bootstrap. */
export function seedBrandMembersCache(
    queryClient: QueryClient,
    userId: number,
    members: BrandMember[],
): void {
    queryClient.setQueryData(brandKeys.BrandMembers(userId), members);
}
