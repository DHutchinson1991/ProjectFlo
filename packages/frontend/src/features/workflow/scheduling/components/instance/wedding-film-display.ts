export type WeddingFilmTemplate = {
    key: string;
    name: string;
    filmType: string;
    activityName: string | null;
    cameraCount: number | null;
    placed: boolean;
};

export function weddingFilmDisplayTitle(film: {
    name?: string | null;
    title?: string | null;
    camera_count?: number | null;
}): string {
    if (film.title && film.title.trim()) return film.title.trim();
    const name = film.name || 'Film';
    if (name === 'Ceremony Film' && (film.camera_count ?? 0) > 1) {
        return `${name} · ${film.camera_count} cameras`;
    }
    return name;
}
