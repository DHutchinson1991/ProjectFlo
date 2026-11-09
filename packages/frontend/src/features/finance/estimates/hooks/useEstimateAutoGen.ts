'use client';

import { useCallback } from 'react';
import { servicePackagesApi } from '@/features/catalog/packages/api';
import { useBrand } from '@/features/platform/brand';
import { buildOfferEstimateLines } from '@/shared/utils/pricing';
import type { LineItem } from '@/features/finance/shared/components/line-item-editor';
import type { Inquiry } from '@/features/workflow/inquiries/types';

const makeTempId = () => `item-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

export interface AutoGenResult {
    initialItems: LineItem[];
    pkgTitle: string;
}

function coverageLine(title: string): LineItem {
    return {
        tempId: makeTempId(),
        description: title ? `${title} coverage` : 'Coverage',
        category: 'Coverage',
        quantity: 1,
        unit: 'Qty',
        unit_price: 0,
        total: 0,
    };
}

/**
 * A new estimate starts from the same pre-tax package breakdown the menu shows.
 */
export function useEstimateAutoGen(inquiry: Inquiry) {
    const { currentBrand } = useBrand();

    const generateInitialItems = useCallback(async (): Promise<AutoGenResult> => {
        const pkgTitle = inquiry.package_contents_snapshot?.package_name || inquiry.selected_package?.name || '';
        const packageId = inquiry.selected_package_id;
        const brandId = currentBrand?.id;
        if (!packageId || !brandId) {
            return { initialItems: [coverageLine(pkgTitle)], pkgTitle };
        }

        try {
            const price = await servicePackagesApi.estimatePrice(brandId, Number(packageId));
            const lines = buildOfferEstimateLines({
                crewCost: price.summary.crewCost,
                equipmentCost: price.summary.equipmentCost,
                taskCost: price.summary.taskCost,
                deliverables: price.deliverables?.items ?? [],
            });
            const initialItems = lines.length > 0
                ? lines.map((line) => ({
                    tempId: makeTempId(),
                    description: line.description,
                    category: line.description,
                    quantity: line.quantity,
                    unit: 'Qty',
                    unit_price: line.unit_price,
                    total: line.unit_price,
                }))
                : [coverageLine(price.packageName || pkgTitle)];
            return { initialItems, pkgTitle: price.packageName || pkgTitle };
        } catch (err) {
            console.error('Failed to price the package for a new estimate:', err);
            return { initialItems: [coverageLine(pkgTitle)], pkgTitle };
        }
    }, [inquiry, currentBrand]);

    return { generateInitialItems };
}
