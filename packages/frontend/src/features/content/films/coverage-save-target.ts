export type CoverageFilmMode = 'library' | 'project' | 'inquiry';

/** Camera and audio edits on a booked wedding stay on that wedding's film. */
export function coverageSaveTarget(
  mode: CoverageFilmMode | null | undefined,
): 'booked-film' | 'library-film' {
  return mode === 'project' || mode === 'inquiry' ? 'booked-film' : 'library-film';
}
