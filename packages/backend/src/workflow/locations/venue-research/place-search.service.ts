import { Injectable, Logger } from '@nestjs/common';
import { chooseCommonsPhoto, pickArea, type CommonsPhoto, type OsmPlace } from './venue-identity';

const USER_AGENT = 'ProjectFlo/1.0 (venue research; local studio)';

let tail: Promise<void> = Promise.resolve();

function paced<T>(work: () => Promise<T>): Promise<T> {
    const run = tail.then(async () => {
        await new Promise((resolve) => setTimeout(resolve, 1100));
        return work();
    });
    tail = run.then(() => undefined, () => undefined);
    return run;
}

@Injectable()
export class PlaceSearchService {
    private readonly logger = new Logger(PlaceSearchService.name);

    async searchVenue(name: string, postcode: string | null): Promise<OsmPlace[]> {
        const query = [name, postcode, 'United Kingdom'].filter(Boolean).join(', ');
        return this.nominatim(query, { limit: '5' });
    }

    async searchArea(name: string): Promise<OsmPlace[]> {
        const broad = await this.nominatim(`${name}, United Kingdom`, { limit: '8' });
        const boundary = pickArea(broad);
        if (boundary?.category === 'boundary') return broad;
        const settlement = await this.nominatim(name, { limit: '1', featuretype: 'settlement', countrycodes: 'gb' });
        const point = settlement[0];
        if (!point) return broad;
        const containing = await this.reverse(point.lat, point.lng);
        return containing ? [...broad, containing, ...settlement] : [...broad, ...settlement];
    }

    async findPhoto(name: string): Promise<CommonsPhoto | null> {
        try {
            const url = new URL('https://commons.wikimedia.org/w/api.php');
            url.searchParams.set('action', 'query');
            url.searchParams.set('generator', 'search');
            url.searchParams.set('gsrsearch', name);
            url.searchParams.set('gsrnamespace', '6');
            url.searchParams.set('gsrlimit', '5');
            url.searchParams.set('prop', 'imageinfo');
            url.searchParams.set('iiprop', 'url|extmetadata|mime');
            url.searchParams.set('format', 'json');
            const payload = await paced(() => this.getJson(url));
            const pages = payload?.query?.pages ? Object.values(payload.query.pages) as CommonsPage[] : [];
            return chooseCommonsPhoto(name, pages.map((page) => {
                const info = page.imageinfo?.[0];
                const meta = info?.extmetadata ?? {};
                return {
                    title: page.title ?? '',
                    url: info?.url ?? '',
                    mime: info?.mime ?? '',
                    author: meta.Artist?.value ?? '',
                    license: meta.LicenseShortName?.value ?? '',
                    sourceUrl: info?.descriptionurl ?? '',
                };
            }).filter((file) => file.url && file.sourceUrl));
        } catch (error) {
            this.logger.warn(`Commons lookup failed: ${error instanceof Error ? error.message : 'unknown'}`);
            return null;
        }
    }

    private async nominatim(query: string, extra: Record<string, string>): Promise<OsmPlace[]> {
        try {
            const url = new URL('https://nominatim.openstreetmap.org/search');
            url.searchParams.set('q', query);
            url.searchParams.set('format', 'jsonv2');
            url.searchParams.set('addressdetails', '1');
            url.searchParams.set('extratags', '1');
            for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
            const rows = await paced(() => this.getJson(url));
            return Array.isArray(rows) ? rows.map(parsePlace).filter((place) => place.name && Number.isFinite(place.lat)) : [];
        } catch (error) {
            this.logger.warn(`Nominatim lookup failed: ${error instanceof Error ? error.message : 'unknown'}`);
            return [];
        }
    }

    private async reverse(lat: number, lng: number): Promise<OsmPlace | null> {
        try {
            const url = new URL('https://nominatim.openstreetmap.org/reverse');
            url.searchParams.set('lat', String(lat));
            url.searchParams.set('lon', String(lng));
            url.searchParams.set('format', 'jsonv2');
            url.searchParams.set('zoom', '10');
            url.searchParams.set('addressdetails', '1');
            const row = await paced(() => this.getJson(url));
            if (!row || row.error) return null;
            return parsePlace(row);
        } catch (error) {
            this.logger.warn(`Nominatim reverse failed: ${error instanceof Error ? error.message : 'unknown'}`);
            return null;
        }
    }

    private async getJson(url: URL): Promise<any> {
        const response = await fetch(url, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
    }
}

interface CommonsPage {
    title?: string;
    imageinfo?: Array<{
        url?: string;
        descriptionurl?: string;
        mime?: string;
        extmetadata?: { Artist?: { value?: string }; LicenseShortName?: { value?: string } };
    }>;
}

function parsePlace(row: any): OsmPlace {
    const box = Array.isArray(row.boundingbox) ? row.boundingbox.map(Number) : [];
    const extra = row.extratags ?? {};
    const address = row.address ?? {};
    return {
        name: row.name || String(row.display_name || '').split(',')[0]?.trim() || '',
        category: row.category || row.class || '',
        type: row.type || '',
        lat: Number(row.lat),
        lng: Number(row.lon),
        boundingBox: box.length === 4 && box.every(Number.isFinite)
            ? { south: box[0], north: box[1], west: box[2], east: box[3] }
            : null,
        postcode: address.postcode ?? null,
        address: row.display_name ?? null,
        city: address.city || address.town || address.village || null,
        website: extra.website || extra['contact:website'] || null,
        description: typeof extra.description === 'string' ? extra.description : null,
        osmType: row.osm_type || '',
        osmId: String(row.osm_id ?? ''),
    };
}
