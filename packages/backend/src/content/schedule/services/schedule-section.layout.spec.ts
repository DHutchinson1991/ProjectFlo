import { readFileSync } from 'fs';
import { join } from 'path';
import { flattenScheduleDay, layoutScheduleDay } from '../../../../../shared/src/schedule-sections';

describe('optional schedule sections', () => {
  const reception = { id: 5, name: 'Reception', order_index: 5 };
  const activities = [
    { id: 1, name: 'Ceremony', order_index: 3, section_id: null },
    { id: 2, name: 'Drinks reception', order_index: 5, section_id: 5 },
    { id: 3, name: 'Wedding breakfast', order_index: 6, section_id: 5 },
    { id: 4, name: 'Speeches', order_index: 7, section_id: 5 },
    { id: 5, name: 'First dance', order_index: 8, section_id: 5 },
    { id: 6, name: 'Evening party', order_index: 9, section_id: 5 },
    { id: 7, name: 'Send-off', order_index: 10, section_id: null },
  ];

  it('keeps Ceremony outside Reception and Speeches inside it', () => {
    const rows = layoutScheduleDay(activities, [reception]);
    expect(rows.map((row) => row.kind === 'activity' ? row.activity.name : row.section.name)).toEqual([
      'Ceremony',
      'Reception',
      'Send-off',
    ]);
    const section = rows.find((row) => row.kind === 'section');
    expect(section && section.kind === 'section' ? section.activities.map((activity) => activity.name) : []).toEqual([
      'Drinks reception',
      'Wedding breakfast',
      'Speeches',
      'First dance',
      'Evening party',
    ]);
  });

  it('keeps a recreated heading with its activities instead of after Send-off', () => {
    const recreated = { ...reception, order_index: 11 };
    const rows = layoutScheduleDay(activities, [recreated]);
    expect(rows.map((row) => row.kind === 'activity' ? row.activity.name : row.section.name)).toEqual([
      'Ceremony',
      'Reception',
      'Send-off',
    ]);
  });

  it('keeps an activity and its order when the heading is removed', () => {
    const withoutHeading = activities.map((activity) => (
      activity.section_id === reception.id ? { ...activity, section_id: null } : activity
    ));
    const rows = layoutScheduleDay(withoutHeading, []);
    expect(rows.map((row) => row.kind === 'activity' ? row.activity.name : '')).toEqual([
      'Ceremony',
      'Drinks reception',
      'Wedding breakfast',
      'Speeches',
      'First dance',
      'Evening party',
      'Send-off',
    ]);
  });

  it('orders a non-wedding day the same way', () => {
    const rows = flattenScheduleDay(
      [
        { id: 1, name: 'Registration', order_index: 0, section_id: null },
        { id: 2, name: 'Keynote', order_index: 1, section_id: 9 },
        { id: 3, name: 'Panel', order_index: 2, section_id: 9 },
        { id: 4, name: 'Close', order_index: 4, section_id: null },
      ],
      [{ id: 9, name: 'Programme', order_index: 1 }],
    );
    expect(rows.map((row) => row.activity?.name)).toEqual(['Registration', 'Keynote', 'Panel', 'Close']);
    expect(rows[1]?.heading?.name).toBe('Programme');
  });

  it('wedding starter makes Speeches an activity under Reception', () => {
    const source = readFileSync(
      join(__dirname, '../../../../../../packages/frontend/src/features/catalog/packages/components/creation/helpers/manual-day-plan.ts'),
      'utf8',
    );
    expect(source).toContain("key: 'wedding-speeches', name: 'Speeches'");
    expect(source).toContain("sectionKey: 'wedding-reception', sectionName: 'Reception'");
    expect(source).toContain('name: "Best man\'s speech"');
    expect(source).toContain("key: 'wedding-ceremony', name: 'Ceremony'");
    expect(source).not.toContain("key: 'wedding-reception', name: 'Reception'");
    expect(source).toContain("sectionKey: 'cultural-celebration'");
  });
});
