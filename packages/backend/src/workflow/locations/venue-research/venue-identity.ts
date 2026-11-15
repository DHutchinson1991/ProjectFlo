/** Pure venue matching. No network and no database. */

export const COORDINATE_REVIEW_METRES = 500;

export interface CustomerPlace {
    role: 'ceremony' | 'reception';
    kind: 'unknown' | 'area' | 'venue';
    text: string | null;
    name: string | null;
    address: string | null;
    postcode: string | null;
    lat: number | null;
    lng: number | null;
}

export interface LibraryCandidate {
    id: number;
    name: string;
    addressLine1: string | null;
    city: string | null;
    postalCode: string | null;
    lat: number | null;
    lng: number | null;
    website: string | null;
    sourcedDescription: string | null;
    photoUrl: string | null;
    osmId: string | null;
    locks: Record<string, boolean>;
}

export interface OsmPlace {
    name: string;
    category: string;
    type: string;
    lat: number;
    lng: number;
    boundingBox: { south: number; north: number; west: number; east: number } | null;
    postcode: string | null;
    address: string | null;
    city: string | null;
    website: string | null;
    description: string | null;
    osmType: string;
    osmId: string;
}

export interface FieldSuggestion {
    field: string;
    proposed: string;
}

export interface EnrichmentFill {
    website?: string;
    sourcedDescription?: string;
    descriptionAttribution?: string;
    photoUrl?: string;
    photoAuthor?: string;
    photoLicense?: string;
    photoSourceUrl?: string;
    photoProvenance?: string;
    osmType?: string;
    osmId?: string;
    bbox?: OsmPlace['boundingBox'];
    suggestedLat?: number;
    suggestedLng?: number;
}

export interface ResearchPlan {
    outcome: 'unknown' | 'unresolved' | 'choice' | 'area' | 'reuse' | 'create';
    customerText: string | null;
    reuseId?: number;
    area?: OsmPlace;
    osm?: OsmPlace | null;
    identityStatus?: string;
    identityNote?: string | null;
    fill?: EnrichmentFill;
    suggestions?: FieldSuggestion[];
    candidates?: Array<{ locationId?: number; osm?: OsmPlace; name: string; address: string | null }>;
}

export interface CommonsPhoto {
    url: string;
    author: string;
    license: string;
    sourceUrl: string;
}

const AREA_PLACE_TYPES = new Set(['town', 'city', 'village', 'county', 'state', 'region', 'municipality']);
const VENUE_CATEGORIES = new Set(['building', 'amenity', 'tourism', 'leisure', 'historic', 'landuse']);

export function normaliseName(value: string | null | undefined): string {
    return (value ?? '')
        .toLowerCase()
        .replace(/\b(the|estate|hall|hotel|venue)\b/g, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function normalisePostcode(value: string | null | undefined): string {
    return (value ?? '').toUpperCase().replace(/\s+/g, '');
}

export function extractPostcode(value: string | null | undefined): string | null {
    const match = (value ?? '').toUpperCase().match(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/);
    return match ? match[0].replace(/\s+/g, ' ').trim() : null;
}

export function namesMatch(left: string | null | undefined, right: string | null | undefined): boolean {
    const a = normaliseName(left);
    const b = normaliseName(right);
    if (!a || !b) return false;
    return a === b || a.includes(b) || b.includes(a);
}

export function postcodesCompatible(left: string | null | undefined, right: string | null | undefined): boolean {
    const a = normalisePostcode(left);
    const b = normalisePostcode(right);
    if (!a || !b) return true;
    return a === b;
}

export function postcodesEqual(left: string | null | undefined, right: string | null | undefined): boolean {
    const a = normalisePostcode(left);
    const b = normalisePostcode(right);
    return Boolean(a && b && a === b);
}

export function haversineMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRad = (degrees: number) => (degrees * Math.PI) / 180;
    const earth = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * earth * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function researchKey(place: CustomerPlace): string {
    return [place.kind, place.text ?? '', place.postcode ?? '', place.lat ?? '', place.lng ?? ''].join('|');
}

export function readCustomerPlace(
    responses: Record<string, unknown> | null | undefined,
    role: 'ceremony' | 'reception',
): CustomerPlace {
    const record = responses ?? {};
    if (role === 'reception') {
        const same = text(record, 'reception_same_place');
        if (same !== 'no') {
            return { role, kind: 'unknown', text: null, name: null, address: null, postcode: null, lat: null, lng: null };
        }
        return readNamedPlace(record, 'reception', 'reception_certainty', 'reception_region', 'reception_location', 'reception_location_address', 'reception_lat', 'reception_lng');
    }
    const named = readNamedPlace(record, 'ceremony', 'venue_certainty', 'venue_region', 'venue_name', 'venue_address', 'venue_lat', 'venue_lng');
    if (named.text || named.kind !== 'unknown') return named;
    const legacy = text(record, 'ceremony_location') ?? text(record, 'venue_details');
    return {
        role,
        kind: legacy ? 'venue' : 'unknown',
        text: legacy,
        name: legacy,
        address: text(record, 'ceremony_location_address') ?? text(record, 'venue_details'),
        postcode: extractPostcode(text(record, 'ceremony_location_address') ?? text(record, 'venue_details')),
        lat: coord(record, 'venue_lat'),
        lng: coord(record, 'venue_lng'),
    };
}

function readNamedPlace(
    record: Record<string, unknown>,
    role: 'ceremony' | 'reception',
    certaintyKey: string,
    regionKey: string,
    nameKey: string,
    addressKey: string,
    latKey: string,
    lngKey: string,
): CustomerPlace {
    const certainty = (text(record, certaintyKey) ?? '').toLowerCase();
    const region = text(record, regionKey);
    const name = text(record, nameKey) ?? (role === 'ceremony' ? text(record, 'venue_details') : text(record, 'reception_details'));
    const address = text(record, addressKey);
    if (certainty === 'unknown' || certainty === 'unsure') {
        return { role, kind: 'unknown', text: null, name: null, address: null, postcode: null, lat: null, lng: null };
    }
    if (certainty === 'area' || (!name && region)) {
        return { role, kind: region ? 'area' : 'unknown', text: region, name: region, address: null, postcode: null, lat: null, lng: null };
    }
    if (!name && !address) {
        return { role, kind: 'unknown', text: null, name: null, address: null, postcode: null, lat: null, lng: null };
    }
    const label = [name, address].filter(Boolean).join(', ');
    return {
        role,
        kind: 'venue',
        text: label,
        name,
        address,
        postcode: extractPostcode(address) ?? extractPostcode(name),
        lat: coord(record, latKey),
        lng: coord(record, lngKey),
    };
}

function text(record: Record<string, unknown>, key: string): string | null {
    const value = record[key];
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed || null;
}

function coord(record: Record<string, unknown>, key: string): number | null {
    const value = record[key];
    if (value == null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

export function isDiscardedHit(place: OsmPlace): boolean {
    if (['highway', 'railway', 'aeroway'].includes(place.category)) return true;
    if (place.category === 'place' && ['suburb', 'neighbourhood', 'locality', 'quarter', 'farm'].includes(place.type)) return true;
    return false;
}

export function pickArea(results: OsmPlace[]): OsmPlace | null {
    const usable = results.filter((place) => !isDiscardedHit(place));
    const admin = usable.find((place) => place.category === 'boundary' && place.type === 'administrative');
    if (admin) return admin;
    const boundary = usable.find((place) => place.category === 'boundary');
    if (boundary) return boundary;
    return usable.find((place) => place.category === 'place' && AREA_PLACE_TYPES.has(place.type)) ?? null;
}

export function venueCandidates(results: OsmPlace[]): OsmPlace[] {
    return results.filter((place) => !isDiscardedHit(place) && VENUE_CATEGORIES.has(place.category));
}

export function matchLibrary(
    rows: LibraryCandidate[],
    name: string | null,
    postcode: string | null,
): { outcome: 'none' | 'one' | 'many'; rows: LibraryCandidate[] } {
    const named = rows.filter((row) => namesMatch(row.name, name));
    const compatible = named.filter((row) => postcodesCompatible(row.postalCode, postcode));
    const exactPostcode = compatible.filter((row) => postcodesEqual(row.postalCode, postcode));
    const chosen = exactPostcode.length > 0 ? exactPostcode : compatible;
    if (chosen.length === 1) return { outcome: 'one', rows: chosen };
    if (chosen.length > 1) return { outcome: 'many', rows: chosen };
    return { outcome: 'none', rows: [] };
}

export function readLocks(value: unknown): Record<string, boolean> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const locks: Record<string, boolean> = {};
    for (const [key, locked] of Object.entries(value as Record<string, unknown>)) {
        if (locked === true) locks[key] = true;
    }
    return locks;
}

export function planLocationResearch(input: {
    customer: CustomerPlace;
    libraryRows: LibraryCandidate[];
    osmResults: OsmPlace[];
    photo?: CommonsPhoto | null;
}): ResearchPlan {
    const { customer } = input;
    if (customer.kind === 'unknown' || !customer.text) {
        return { outcome: 'unknown', customerText: customer.text };
    }
    if (customer.kind === 'area') return planArea(input);
    return planVenue(input);
}

function planArea(input: { customer: CustomerPlace; libraryRows: LibraryCandidate[]; osmResults: OsmPlace[] }): ResearchPlan {
    const area = pickArea(input.osmResults);
    if (!area) return { outcome: 'unresolved', customerText: input.customer.text };
    const match = matchLibrary(input.libraryRows, area.name, null);
    if (match.outcome === 'many') {
        return { outcome: 'choice', customerText: input.customer.text, candidates: match.rows.map(libraryCandidate) };
    }
    return {
        outcome: 'area',
        customerText: input.customer.text,
        reuseId: match.outcome === 'one' ? match.rows[0].id : undefined,
        area,
        identityStatus: 'approximate',
        identityNote: `${area.name} is an approximate area. No building pin or photograph is attached.`,
        fill: {
            osmType: area.osmType,
            osmId: area.osmId,
            bbox: area.boundingBox,
        },
    };
}

function planVenue(input: {
    customer: CustomerPlace;
    libraryRows: LibraryCandidate[];
    osmResults: OsmPlace[];
    photo?: CommonsPhoto | null;
}): ResearchPlan {
    const match = matchLibrary(input.libraryRows, input.customer.name, input.customer.postcode);
    if (match.outcome === 'many') {
        return { outcome: 'choice', customerText: input.customer.text, candidates: match.rows.map(libraryCandidate) };
    }
    const venues = venueCandidates(input.osmResults);
    if (match.outcome === 'one') {
        const row = match.rows[0];
        const aligned = venues.filter((place) => namesMatch(place.name, row.name) && postcodesCompatible(place.postcode, row.postalCode));
        const osm = aligned.length === 1 ? aligned[0] : null;
        const assessed = assessExisting(row, osm, input.photo ?? null);
        return {
            outcome: 'reuse',
            customerText: input.customer.text,
            reuseId: row.id,
            osm,
            ...assessed,
        };
    }
    if (venues.length > 1) {
        return { outcome: 'choice', customerText: input.customer.text, candidates: venues.map(osmCandidate) };
    }
    if (venues.length === 0) return { outcome: 'unresolved', customerText: input.customer.text };
    const osm = venues[0];
    return {
        outcome: 'create',
        customerText: input.customer.text,
        osm,
        identityStatus: 'needs_review',
        identityNote: 'One map result matched this name. It stays unconfirmed until the name, address, postcode and pin are reviewed.',
        fill: fillFromOsm(osm, input.photo ?? null, true),
        suggestions: [],
    };
}

function assessExisting(row: LibraryCandidate, osm: OsmPlace | null, photo: CommonsPhoto | null): Pick<ResearchPlan, 'identityStatus' | 'identityNote' | 'fill' | 'suggestions'> {
    const fill = fillFromOsm(osm, photo, false);
    const suggestions: FieldSuggestion[] = [];
    if (osm) {
        consider(row.website, osm.website, 'website', row.locks.website, fill, suggestions);
        consider(row.sourcedDescription, osm.description, 'sourcedDescription', row.locks.description, fill, suggestions);
    }
    if (photo) {
        consider(row.photoUrl, photo.url, 'photoUrl', row.locks.photo, fill, suggestions);
    }
    if (!osm) {
        return {
            identityStatus: 'needs_review',
            identityNote: 'Matched an existing location. No single map result was used to certify it.',
            fill,
            suggestions,
        };
    }
    if (row.lat != null && row.lng != null) {
        const distance = haversineMetres(row.lat, row.lng, osm.lat, osm.lng);
        delete fill.suggestedLat;
        delete fill.suggestedLng;
        if (distance > COORDINATE_REVIEW_METRES) {
            return {
                identityStatus: 'discrepancy',
                identityNote: `OpenStreetMap places ${osm.name} about ${(distance / 1000).toFixed(1)} km from the studio pin. The studio pin is unchanged.`,
                fill: { ...fill, suggestedLat: osm.lat, suggestedLng: osm.lng },
                suggestions,
            };
        }
        if (namesMatch(row.name, osm.name) && postcodesEqual(row.postalCode, osm.postcode)) {
            return {
                identityStatus: 'verified',
                identityNote: null,
                fill,
                suggestions,
            };
        }
        return {
            identityStatus: 'needs_review',
            identityNote: 'The map result is near the studio pin, but the name or postcode is not an exact match. The studio pin is unchanged.',
            fill,
            suggestions,
        };
    }
    return {
        identityStatus: 'needs_review',
        identityNote: 'A map pin is available. A single result is not a confirmed venue, so the stored pin is unchanged.',
        fill: { ...fill, suggestedLat: osm.lat, suggestedLng: osm.lng },
        suggestions,
    };
}

function consider(
    current: string | null,
    proposed: string | null,
    field: string,
    locked: boolean | undefined,
    fill: EnrichmentFill,
    suggestions: FieldSuggestion[],
) {
    if (!proposed || locked) {
        clearFill(fill, field);
        return;
    }
    if (!current) return;
    clearFill(fill, field);
    if (current.trim() !== proposed.trim()) suggestions.push({ field, proposed });
}

function clearFill(fill: EnrichmentFill, field: string) {
    if (field === 'website') delete fill.website;
    if (field === 'sourcedDescription') {
        delete fill.sourcedDescription;
        delete fill.descriptionAttribution;
    }
    if (field === 'photoUrl') {
        delete fill.photoUrl;
        delete fill.photoAuthor;
        delete fill.photoLicense;
        delete fill.photoSourceUrl;
        delete fill.photoProvenance;
    }
}

function fillFromOsm(osm: OsmPlace | null, photo: CommonsPhoto | null, includeSuggestionPin: boolean): EnrichmentFill {
    const fill: EnrichmentFill = {};
    if (!osm && !photo) return fill;
    if (osm?.website) fill.website = osm.website;
    if (osm?.description) {
        fill.sourcedDescription = osm.description;
        fill.descriptionAttribution = '© OpenStreetMap contributors';
    }
    if (osm) {
        fill.osmType = osm.osmType;
        fill.osmId = osm.osmId;
        if (includeSuggestionPin) {
            fill.suggestedLat = osm.lat;
            fill.suggestedLng = osm.lng;
        }
    }
    if (photo) {
        fill.photoUrl = photo.url;
        fill.photoAuthor = photo.author;
        fill.photoLicense = photo.license;
        fill.photoSourceUrl = photo.sourceUrl;
        fill.photoProvenance = 'commons';
    }
    return fill;
}

function libraryCandidate(row: LibraryCandidate) {
    return {
        locationId: row.id,
        name: row.name,
        address: [row.addressLine1, row.city, row.postalCode].filter(Boolean).join(', ') || null,
    };
}

function osmCandidate(place: OsmPlace) {
    return {
        osm: place,
        name: place.name,
        address: place.address,
    };
}

export function allowedPhotoLicense(license: string | null | undefined): boolean {
    const value = (license ?? '').trim().toLowerCase();
    if (!value) return false;
    if (value === 'public domain' || value.startsWith('cc0')) return true;
    return /^cc by( |-sa)?( \d(\.\d)?)?$/.test(value);
}

export function chooseCommonsPhoto(
    venueName: string,
    files: Array<{ title: string; url: string; author: string; license: string; sourceUrl: string; mime: string }>,
): CommonsPhoto | null {
    const ranked = files
        .filter((file) => allowedPhotoLicense(file.license) && /^image\/(jpeg|png|webp)$/.test(file.mime))
        .map((file) => {
            const title = file.title.toLowerCase();
            let score = 0;
            if (namesMatch(file.title.replace(/^file:/i, '').replace(/\.[a-z0-9]+$/i, ''), venueName)) score += 10;
            if (/\b1[0-9]{3}\b/.test(title)) score -= 5;
            if (title.includes(normaliseName(venueName))) score += 2;
            return { file, score };
        })
        .sort((left, right) => right.score - left.score);
    const winner = ranked[0];
    if (!winner || winner.score < 2) return null;
    return {
        url: winner.file.url,
        author: stripTags(winner.file.author) || 'Wikimedia Commons',
        license: winner.file.license,
        sourceUrl: winner.file.sourceUrl,
    };
}

function stripTags(value: string): string {
    return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
