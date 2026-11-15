export interface ScheduleSectionRef {
  id: number;
  name: string;
  order_index: number;
}

export interface ScheduleActivityRef {
  id: number;
  name: string;
  order_index: number;
  section_id: number | null;
}

export type ScheduleLayoutRow =
  | { kind: 'activity'; order: number; activity: ScheduleActivityRef }
  | { kind: 'section'; order: number; section: ScheduleSectionRef; activities: ScheduleActivityRef[] };

/**
 * Place unsectioned activities and section blocks on one day.
 * A section is a heading. Its activities stay inside it, sorted by their own order.
 * Ceremony, with no section, stays a single activity row.
 */
export function layoutScheduleDay(
  activities: ScheduleActivityRef[],
  sections: ScheduleSectionRef[],
): ScheduleLayoutRow[] {
  const rows: ScheduleLayoutRow[] = [];
  for (const activity of activities) {
    if (activity.section_id == null) {
      rows.push({ kind: 'activity', order: activity.order_index, activity });
    }
  }
  for (const section of sections) {
    const members = activities
      .filter((activity) => activity.section_id === section.id)
      .sort((left, right) => left.order_index - right.order_index || left.id - right.id);
    // A heading created at the end of the day must still sit with its earliest activity.
    const order = members.length > 0 ? members[0].order_index : section.order_index;
    rows.push({ kind: 'section', order, section, activities: members });
  }
  rows.sort((left, right) => left.order - right.order || left.kind.localeCompare(right.kind));
  return rows;
}

/** Flatten a day for a table: section headings then the activities that belong there. */
export function flattenScheduleDay(
  activities: ScheduleActivityRef[],
  sections: ScheduleSectionRef[],
): Array<{ heading: ScheduleSectionRef | null; activity: ScheduleActivityRef | null }> {
  const flat: Array<{ heading: ScheduleSectionRef | null; activity: ScheduleActivityRef | null }> = [];
  for (const row of layoutScheduleDay(activities, sections)) {
    if (row.kind === 'activity') {
      flat.push({ heading: null, activity: row.activity });
      continue;
    }
    if (row.activities.length === 0) {
      flat.push({ heading: row.section, activity: null });
      continue;
    }
    row.activities.forEach((activity, index) => {
      flat.push({ heading: index === 0 ? row.section : null, activity });
    });
  }
  return flat;
}
