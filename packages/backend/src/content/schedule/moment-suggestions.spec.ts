import { suggestMissingMoments } from './moment-suggestions';

describe('suggestMissingMoments', () => {
  const templates = [
    { activityName: 'Ceremony', name: 'Processional', description: null, durationSeconds: 180, orderIndex: 0 },
    { activityName: 'Ceremony', name: 'Vows', description: 'The vows', durationSeconds: 300, orderIndex: 1 },
    { activityName: 'Ceremony', name: 'First kiss', description: null, durationSeconds: 60, orderIndex: 2 },
    { activityName: 'Speeches', name: "Best man's speech", description: null, durationSeconds: 180, orderIndex: 0 },
  ];

  it('offers template moments that are not already on the activity', () => {
    const [ceremony] = suggestMissingMoments(
      [{ id: 4, name: 'Ceremony', moments: [{ name: 'First Kiss' }] }],
      templates,
    );
    expect(ceremony.unchanged).toEqual(['First kiss']);
    expect(ceremony.add.map((moment) => moment.name)).toEqual(['Processional', 'Vows']);
  });

  it('does not offer a moment that was removed', () => {
    const [ceremony] = suggestMissingMoments(
      [{ id: 4, name: 'Ceremony', moments: [{ name: 'Vows' }] }],
      templates,
    );
    expect(ceremony.add.map((moment) => moment.name)).not.toContain('Vows');
  });

  it('marks an activity with no blueprint row as having no default', () => {
    const [detail] = suggestMissingMoments(
      [{ id: 1, name: 'Detail shots', moments: [] }],
      templates,
      ['Ceremony', 'Speeches', 'Detail shots'],
    );
    expect(detail.classification).toBe('no-default');
    expect(detail.add).toEqual([]);
  });

  it('does not put back a moment that was removed on purpose', () => {
    const [ceremony] = suggestMissingMoments(
      [{ id: 4, name: 'Ceremony', moments: [{ name: 'Vows', removed: true }] }],
      templates,
    );
    expect(ceremony.add.map((moment) => moment.name)).not.toContain('Vows');
    expect(ceremony.classification).toBe('missing');
    expect(ceremony.removed).toEqual(['Vows']);
  });
});
