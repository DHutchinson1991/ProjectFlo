export type ScheduleActivitySnap = {
  name: string;
  orderIndex: number;
  startTime: string | null;
  endTime: string | null;
  locationLabel: string | null;
};

export type ScheduleHandoverDiff = {
  matches: boolean;
  missing: string[];
  extra: string[];
};

/** Compare an inquiry schedule with the project copy. Order, time, and location are part of the identity. */
export function scheduleHandoverDiff(
  source: ScheduleActivitySnap[],
  transferred: ScheduleActivitySnap[],
): ScheduleHandoverDiff {
  const sourceKeys = source.map(activityKey);
  const transferredKeys = transferred.map(activityKey);
  const missing = sourceKeys.filter((key) => !transferredKeys.includes(key));
  const extra = transferredKeys.filter((key) => !sourceKeys.includes(key));
  return {
    matches: missing.length === 0 && extra.length === 0 && source.length === transferred.length,
    missing,
    extra,
  };
}

function activityKey(activity: ScheduleActivitySnap): string {
  return [
    activity.orderIndex,
    activity.name,
    activity.startTime ?? '',
    activity.endTime ?? '',
    activity.locationLabel ?? '',
  ].join('|');
}
