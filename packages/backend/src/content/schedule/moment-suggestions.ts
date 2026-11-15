export type MomentTemplate = {
  activityName: string;
  name: string;
  description: string | null;
  durationSeconds: number;
  orderIndex: number;
};

export type ActivityMoments = {
  id: number;
  name: string;
  moments: Array<{ name: string; removed?: boolean }>;
};

export type MomentSuggestion = {
  activityId: number;
  activityName: string;
  existing: string[];
  removed: string[];
  add: Array<{ name: string; description: string | null; durationSeconds: number; orderIndex: number }>;
  unchanged: string[];
  classification: 'complete' | 'missing' | 'no-default' | 'removed';
};

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Compare each activity with the blueprint.
 * A removed moment is not offered again.
 * An activity with no blueprint row is "no-default", not missing.
 */
export function suggestMissingMoments(
  activities: ActivityMoments[],
  templates: MomentTemplate[],
  activityNames: string[] = [],
): MomentSuggestion[] {
  const byActivity = new Map<string, MomentTemplate[]>();
  const known = new Set(activityNames.map(normalise));
  for (const template of templates) {
    const key = normalise(template.activityName);
    known.add(key);
    byActivity.set(key, [...(byActivity.get(key) ?? []), template]);
  }
  return activities.map((activity) => {
    const key = normalise(activity.name);
    const active = activity.moments.filter((moment) => !moment.removed).map((moment) => moment.name);
    const removed = activity.moments.filter((moment) => moment.removed).map((moment) => moment.name);
    const blocked = new Set([...active, ...removed].map(normalise));
    if (!known.has(key)) {
      return row(activity, active, removed, [], [], 'no-default');
    }
    const matches = byActivity.get(key) ?? [];
    if (matches.length === 0) return row(activity, active, removed, [], [], 'no-default');
    const add = matches.filter((template) => !blocked.has(normalise(template.name)));
    const unchanged = matches.filter((template) => active.map(normalise).includes(normalise(template.name))).map((template) => template.name);
    const removedTemplate = matches.filter((template) => removed.map(normalise).includes(normalise(template.name))).map((template) => template.name);
    const classification = add.length > 0 ? 'missing' : removedTemplate.length > 0 && unchanged.length === 0 ? 'removed' : 'complete';
    return row(activity, active, removed, add, unchanged, classification);
  });
}

function row(
  activity: ActivityMoments,
  existing: string[],
  removed: string[],
  add: MomentTemplate[],
  unchanged: string[],
  classification: MomentSuggestion['classification'],
): MomentSuggestion {
  return {
    activityId: activity.id,
    activityName: activity.name,
    existing,
    removed,
    add: add.map((template) => ({
      name: template.name,
      description: template.description,
      durationSeconds: template.durationSeconds,
      orderIndex: template.orderIndex,
    })),
    unchanged,
    classification,
  };
}
