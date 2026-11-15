import { buildOfferEstimateLines, computeOfferCrewCost, computePackagePricing, countSlotsMissingRate, scheduledDeposit } from '@projectflo/shared';

describe('offer price', () => {
  it('keeps tax outside the pre-tax subtotal', () => {
    const price = computePackagePricing(10, 20, 20, 30, 40);
    expect(price.equipmentCost).toBe(10);
    expect(price.crewCost).toBe(20);
    expect(price.taskCost).toBe(30);
    expect(price.deliverablesCost).toBe(40);
    expect(price.subtotal).toBe(100);
    expect(price.tax.amount).toBe(20);
    expect(price.tax.totalWithTax).toBe(120);
    expect(price.subtotal).toBe(
      price.crewCost + price.equipmentCost + price.taskCost + price.deliverablesCost,
    );
  });

  it('builds estimate lines that add up to the subtotal', () => {
    const lines = buildOfferEstimateLines({
      crewCost: 20,
      equipmentCost: 10,
      taskCost: 30,
      deliverables: [
        { name: 'Highlight film', price: 40 },
        { name: 'USB', price: 0 },
      ],
    });
    const sum = lines.reduce((total, line) => total + line.quantity * line.unit_price, 0);
    expect(lines.map((line) => line.description)).toEqual(['Crew', 'Equipment', 'Tasks', 'Highlight film']);
    expect(sum).toBe(100);
  });

  it('names a lone task line after the package', () => {
    const lines = buildOfferEstimateLines({
      crewCost: 0,
      equipmentCost: 0,
      taskCost: 1151.97,
      deliverables: [],
      packageName: 'Pass 2 Wedding Package',
    });
    expect(lines).toEqual([
      { description: 'Pass 2 Wedding Package', quantity: 1, unit_price: 1151.97 },
    ]);
  });

  it('uses the schedule deposit ahead of a stale stored deposit', () => {
    expect(scheduledDeposit(442.63, [{ amount: 575.99 }, { amount: 575.98 }])).toBe(575.99);
    expect(scheduledDeposit(442.63, [])).toBe(442.63);
    expect(scheduledDeposit(null, [])).toBeNull();
  });

  it('skips the day-rate add-on when that person is already on a task', () => {
    const slots = [{
      hours: 8,
      job_role_id: 4,
      crew: {
        contact: { first_name: 'Ada', last_name: 'Lovelace' },
        job_role_assignments: [{
          job_role_id: 4,
          payment_bracket: { hourly_rate: 0, day_rate: 500 },
        }],
      },
    }];
    const priced = computeOfferCrewCost(slots, [{
      phase: 'Production',
      total_instances: 1,
      total_hours: 8,
      estimated_cost: 500,
      assigned_to_name: 'Ada Lovelace',
    }]);
    const unpriced = computeOfferCrewCost(slots, []);
    expect(priced).toBe(0);
    expect(unpriced).toBe(4000);
  });

  it('charges an hourly person when the task preview has no cost for them', () => {
    const slots = [{
      hours: 8,
      job_role_id: 2,
      crew: {
        contact: { first_name: 'Andy', last_name: 'Galloway' },
        job_role_assignments: [{
          job_role_id: 2,
          payment_bracket: { hourly_rate: 15.96, day_rate: 127.68 },
        }],
      },
    }];
    const open = computeOfferCrewCost(slots, []);
    const alreadyPriced = computeOfferCrewCost(slots, [{
      phase: 'Production',
      total_instances: 1,
      total_hours: 8,
      estimated_cost: 127.68,
      assigned_to_name: 'Andy Galloway',
    }]);
    expect(open).toBe(127.68);
    expect(alreadyPriced).toBe(0);
  });

  it('counts an assigned slot with hours and no bracket as a missing rate', () => {
    const missing = countSlotsMissingRate([{
      hours: 8,
      crew_id: 2,
      job_role_id: 2,
      crew: { job_role_assignments: [] },
    }]);
    const priced = countSlotsMissingRate([{
      hours: 8,
      crew_id: 2,
      job_role_id: 2,
      crew: {
        job_role_assignments: [{
          job_role_id: 2,
          payment_bracket: { hourly_rate: 15.96, day_rate: 127.68 },
        }],
      },
    }]);
    expect(missing).toBe(1);
    expect(priced).toBe(0);
  });
});
