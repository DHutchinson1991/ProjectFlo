"use client";

import React, {
    createContext,
    useContext,
    useState,
    useEffect,
    useCallback,
    useMemo,
    useRef,
    ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/platform/auth";
import { brandsApi } from "@/features/platform/brand/api";
import { brandKeys } from "@/features/platform/brand/constants/query-keys";
import {
    brandFromSnapshot,
    readBrandSnapshot,
    readStoredBrandId,
    resolveActiveBrand,
    writeBrandSnapshot,
} from "@/features/platform/brand/resolve-brand";
import {
    Brand,
    BrandMember,
    BrandContextType,
} from "@/features/platform/brand/types";
import { setBrandId } from "@/shared/api/client";
import { unwrapList } from "@/shared/api/client/unwrap-list";

const BrandContext = createContext<BrandContextType | undefined>(undefined);

function readInitialBrand(): Brand | null {
    const snapshot = readBrandSnapshot();
    return snapshot ? brandFromSnapshot(snapshot) : null;
}

export function useBrand() {
    const context = useContext(BrandContext);
    if (context === undefined) {
        throw new Error("useBrand must be used within a BrandProvider");
    }
    return context;
}

interface BrandProviderProps {
    children: ReactNode;
}

export function BrandProvider({ children }: BrandProviderProps) {
    const { user, isAuthenticated } = useAuth();
    const queryClient = useQueryClient();

    // Hydrate from last session so chrome paints immediately; reconcile when memberships arrive.
    const [currentBrand, setCurrentBrand] = useState<Brand | null>(() => readInitialBrand());
    const brandRef = useRef<Brand | null>(currentBrand);

    const [isSwitching, setIsSwitching] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Track previous auth state so we only clear brand on a real logout
    // (was authenticated → became unauthenticated), NOT on initial mount
    const wasAuthenticated = useRef(false);

    const updateBrand = useCallback((brand: Brand | null) => {
        brandRef.current = brand;
        setCurrentBrand(brand);
        if (brand) {
            setBrandId(brand.id);
            writeBrandSnapshot(brand);
        }
    }, []);

    const {
        data: brandMembers = [],
        isLoading: brandsLoading,
        isFetched: brandsFetched,
        error: brandsError,
    } = useQuery<BrandMember[]>({
        queryKey: user?.id ? brandKeys.BrandMembers(user.id) : brandKeys.BrandMembers(0),
        queryFn: async () => unwrapList<BrandMember>(await brandsApi.getBrandMembers(user!.id)),
        enabled: !!user?.id && isAuthenticated,
        staleTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    useEffect(() => {
        if (brandsError) {
            console.error("Error loading user brands:", brandsError);
        }
    }, [brandsError]);

    const availableBrands = useMemo(
        () => brandMembers.flatMap((member) => (member.brand ? [member.brand] : [])),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- identity by brand ids only
        [brandMembers.map((member) => member.brand?.id).join(",")],
    );

    // Load stored brand preference or set default — runs when brands arrive
    useEffect(() => {
        if (!isAuthenticated || !user || availableBrands.length === 0) {
            return;
        }

        // If brand is already set AND still present in the list, sync the latest
        // data (e.g. updated tax rate) but don't change which brand is active.
        if (brandRef.current) {
            const refreshed = availableBrands.find((b) => b.id === brandRef.current!.id);
            if (refreshed) {
                updateBrand(refreshed);
                return;
            }
        }

        updateBrand(resolveActiveBrand(availableBrands, readStoredBrandId()));
    }, [isAuthenticated, user, availableBrands, updateBrand]);

    const switchBrand = useCallback(
        async (brandId: number) => {
            if (!user) {
                throw new Error("User must be authenticated to switch brands");
            }

            setIsSwitching(true);
            setError(null);

            try {
                const targetBrand = availableBrands.find((brand) => brand.id === brandId);
                if (!targetBrand) {
                    throw new Error("Brand not found in user's available brands");
                }

                updateBrand(targetBrand);

                const brandSpecificPrefixes = [
                    "contacts",
                    "roles",
                    "scenes",
                    "films",
                    "projects",
                    "tasks",
                    "crew",
                ];

                for (const prefix of brandSpecificPrefixes) {
                    await queryClient.invalidateQueries({
                        queryKey: [prefix],
                        exact: false,
                    });
                }
            } catch (err) {
                const errorMessage =
                    err instanceof Error ? err.message : "Failed to switch brand";
                setError(errorMessage);
                throw err;
            } finally {
                setIsSwitching(false);
            }
        },
        [user, availableBrands, queryClient, updateBrand],
    );

    const refreshBrands = useCallback(async () => {
        if (!user) return;
        await queryClient.invalidateQueries({ queryKey: brandKeys.BrandMembers(user.id) });
    }, [user, queryClient]);

    const isBrandSelected = currentBrand !== null;
    const getCurrentBrandId = useCallback(() => {
        return brandRef.current?.id ?? readStoredBrandId();
    }, []);

    // Clear brand state only on actual logout (was authenticated → became unauthenticated)
    useEffect(() => {
        if (isAuthenticated) {
            wasAuthenticated.current = true;
            // Restore chrome immediately after login before memberships reconcile.
            if (!brandRef.current) {
                const snapshot = readBrandSnapshot();
                if (snapshot) {
                    updateBrand(brandFromSnapshot(snapshot));
                }
            }
        } else if (wasAuthenticated.current) {
            wasAuthenticated.current = false;
            brandRef.current = null;
            setCurrentBrand(null);
            // Keep last selected brand id + snapshot so next login restores preference.
        }
    }, [isAuthenticated, updateBrand]);

    const resolvedBrandId =
        currentBrand?.id ??
        (isAuthenticated ? (readStoredBrandId() ?? readBrandSnapshot()?.id ?? null) : null);

    // Memberships still loading only counts when we have nothing to show yet.
    const awaitingBrandList = Boolean(user?.id && isAuthenticated && brandsLoading && !brandsFetched);
    const isLoading = isSwitching || (awaitingBrandList && !currentBrand);

    const value: BrandContextType = {
        currentBrand,
        currentBrandId: resolvedBrandId,
        availableBrands,
        isLoading,
        error: error || (brandsError ? "Failed to load brands" : null),
        switchBrand,
        refreshBrands,
        isBrandSelected,
        getCurrentBrandId,
    };

    return (
        <BrandContext.Provider value={value}>{children}</BrandContext.Provider>
    );
}
