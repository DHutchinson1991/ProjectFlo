export interface PriceBreakdown {
  packageId: number;
  packageName: string;
  currency: string;
  equipment: {
    cameras: number;
    audio: number;
    totalItems: number;
    dailyCost: number;
    items: Array<{ name: string; category: string; dailyRate: number }>;
  };
  crew: {
    crewCount: number;
    assignedCrewCount: number;
    totalHours: number;
    totalCost: number;
    crew: Array<{ position: string; hours: number; rate: number; cost: number }>;
  };
  missingRateCount: number;
  tasks: {
    totalTasks: number;
    totalHours: number;
    totalCost: number;
    byPhase: Record<string, { taskCount: number; hours: number; cost: number }>;
  };
  deliverables: {
    totalCost: number;
    items: Array<{ id: number; name: string; price: number }>;
  };
  summary: {
    equipmentCost: number;
    crewCost: number;
    taskCost: number;
    deliverablesCost: number;
    subtotal: number;
  };
  tax: {
    rate: number;
    amount: number;
    totalWithTax: number;
  };
  warnings: string[];
}
