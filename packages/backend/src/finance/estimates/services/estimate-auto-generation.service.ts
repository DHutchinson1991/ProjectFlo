import { Injectable } from '@nestjs/common';
import { buildOfferEstimateLines } from '@projectflo/shared';
import { PricingService } from '../../../catalog/pricing/pricing.service';
import { AutoEstimateItem } from '../types/estimate-cost.types';

@Injectable()
export class EstimateAutoGenerationService {
  constructor(private readonly pricingService: PricingService) {}

  async buildAutoEstimateItems(
    _inquiryId: number,
    packageId: number,
    brandId: number,
  ): Promise<AutoEstimateItem[]> {
    const price = await this.pricingService.estimatePackagePriceForSystem(packageId, brandId);
    return buildOfferEstimateLines({
      crewCost: price.summary.crewCost,
      equipmentCost: price.summary.equipmentCost,
      taskCost: price.summary.taskCost,
      deliverables: price.deliverables.items,
      packageName: price.packageName,
    }).map((line) => ({
      description: line.description,
      category: line.description,
      quantity: line.quantity,
      unit: 'Qty',
      unit_price: line.unit_price,
    }));
  }
}
