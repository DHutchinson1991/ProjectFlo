import { coverageSaveTarget } from '../../../../../packages/frontend/src/features/content/films/coverage-save-target';

describe('coverage save target', () => {
  it('keeps a booked wedding’s cameras and audio off the original film', () => {
    expect(coverageSaveTarget('project')).toBe('booked-film');
    expect(coverageSaveTarget('inquiry')).toBe('booked-film');
  });

  it('keeps package-film planning on the library film', () => {
    expect(coverageSaveTarget('library')).toBe('library-film');
    expect(coverageSaveTarget(null)).toBe('library-film');
    expect(coverageSaveTarget(undefined)).toBe('library-film');
  });
});
