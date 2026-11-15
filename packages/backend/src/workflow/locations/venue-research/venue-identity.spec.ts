import {
    COORDINATE_REVIEW_METRES,
    chooseCommonsPhoto,
    haversineMetres,
    matchLibrary,
    pickArea,
    planLocationResearch,
    readCustomerPlace,
    venueCandidates,
    type LibraryCandidate,
    type OsmPlace,
} from './venue-identity';

const combermereOsm: OsmPlace = {
    name: 'Combermere Abbey',
    category: 'building',
    type: 'yes',
    lat: 52.9928731,
    lng: -2.6163119,
    boundingBox: null,
    postcode: 'SY13 4AJ',
    address: 'Dark Lane, Whitchurch, Shropshire, SY13 4AJ',
    city: 'Whitchurch',
    website: null,
    description: 'Stately home.',
    osmType: 'way',
    osmId: '435127812',
};

const combermereLibrary = (overrides: Partial<LibraryCandidate> = {}): LibraryCandidate => ({
    id: 7,
    name: 'Combermere Abbey Estate',
    addressLine1: 'Whitchurch Road',
    city: 'Whitchurch',
    postalCode: 'SY13 4AJ',
    lat: 52.9771,
    lng: -2.6656,
    website: null,
    sourcedDescription: null,
    photoUrl: null,
    osmId: null,
    locks: {},
    ...overrides,
});

const telfordServices: OsmPlace = {
    name: 'Telford Services',
    category: 'highway',
    type: 'services',
    lat: 52.677,
    lng: -2.4,
    boundingBox: null,
    postcode: 'TF11 9PG',
    address: 'Telford Services',
    city: 'Shifnal',
    website: null,
    description: null,
    osmType: 'way',
    osmId: '61460753',
};

const telfordBoundary: OsmPlace = {
    name: 'Telford and Wrekin',
    category: 'boundary',
    type: 'administrative',
    lat: 52.721,
    lng: -2.501,
    boundingBox: { south: 52.614, north: 52.828, west: -2.667, east: -2.312 },
    postcode: null,
    address: 'Telford and Wrekin, England',
    city: null,
    website: null,
    description: null,
    osmType: 'relation',
    osmId: '167058',
};

describe('venue identity', () => {
    it('treats Telford as the administrative area and drops the motorway services', () => {
        expect(venueCandidates([telfordServices, telfordBoundary])).toEqual([]);
        const plan = planLocationResearch({
            customer: { role: 'ceremony', kind: 'area', text: 'Telford', name: 'Telford', address: null, postcode: null, lat: null, lng: null },
            libraryRows: [],
            osmResults: [telfordServices, telfordBoundary],
        });
        expect(plan.outcome).toBe('area');
        expect(plan.area?.osmId).toBe('167058');
        expect(plan.identityStatus).toBe('approximate');
        expect(plan.fill?.suggestedLat).toBeUndefined();
        expect(plan.fill?.photoUrl).toBeUndefined();
        expect(pickArea([telfordServices])).toBeNull();
    });

    it('reuses Combermere, fills the empty description, and flags the distant pin', () => {
        const distance = haversineMetres(52.9771, -2.6656, 52.9928731, -2.6163119);
        expect(distance).toBeGreaterThan(COORDINATE_REVIEW_METRES);
        const plan = planLocationResearch({
            customer: {
                role: 'ceremony',
                kind: 'venue',
                text: 'Combermere Abbey, SY13 4AJ',
                name: 'Combermere Abbey',
                address: 'SY13 4AJ',
                postcode: 'SY13 4AJ',
                lat: null,
                lng: null,
            },
            libraryRows: [combermereLibrary()],
            osmResults: [combermereOsm],
            photo: {
                url: 'https://upload.wikimedia.org/example.jpg',
                author: 'Espresso Addict',
                license: 'CC BY-SA 2.5',
                sourceUrl: 'https://commons.wikimedia.org/wiki/File:Combermere_Abbey.jpg',
            },
        });
        expect(plan.outcome).toBe('reuse');
        expect(plan.reuseId).toBe(7);
        expect(plan.identityStatus).toBe('discrepancy');
        expect(plan.identityNote).toContain('studio pin is unchanged');
        expect(plan.fill?.sourcedDescription).toBe('Stately home.');
        expect(plan.fill?.photoAuthor).toBe('Espresso Addict');
        expect(plan.fill).not.toHaveProperty('lat');
        expect(matchLibrary([combermereLibrary(), combermereLibrary({ id: 8, name: 'Somewhere else' })], 'Combermere Abbey', 'SY13 4AJ').rows).toHaveLength(1);
    });

    it('does not verify a single new map result or overwrite a locked photograph', () => {
        const created = planLocationResearch({
            customer: { role: 'ceremony', kind: 'venue', text: 'Hawkstone Hall', name: 'Hawkstone Hall', address: null, postcode: null, lat: null, lng: null },
            libraryRows: [],
            osmResults: [{ ...combermereOsm, name: 'Hawkstone Hall', postcode: null, description: null, website: 'https://example.test' }],
        });
        expect(created.outcome).toBe('create');
        expect(created.identityStatus).toBe('needs_review');
        expect(created.fill?.suggestedLat).toBe(combermereOsm.lat);
        expect(created.fill?.website).toBe('https://example.test');

        const locked = planLocationResearch({
            customer: { role: 'ceremony', kind: 'venue', text: 'Combermere Abbey', name: 'Combermere Abbey', address: null, postcode: 'SY13 4AJ', lat: null, lng: null },
            libraryRows: [combermereLibrary({ photoUrl: '/uploads/studio.jpg', locks: { photo: true }, website: 'https://studio.example', sourcedDescription: 'Studio notes.' })],
            osmResults: [{ ...combermereOsm, website: 'https://other.example', description: 'Different.' }],
            photo: { url: 'https://commons.example/new.jpg', author: 'Someone', license: 'CC BY 4.0', sourceUrl: 'https://commons.example' },
        });
        expect(locked.fill?.photoUrl).toBeUndefined();
        expect(locked.fill?.website).toBeUndefined();
        expect(locked.fill?.sourcedDescription).toBeUndefined();
        expect(locked.suggestions?.map((item) => item.field)).toEqual(['website', 'sourcedDescription']);
    });

    it('asks for a choice when two venues match and leaves an unknown place empty', () => {
        const choice = planLocationResearch({
            customer: { role: 'reception', kind: 'venue', text: 'The Hall', name: 'The Hall', address: null, postcode: null, lat: null, lng: null },
            libraryRows: [],
            osmResults: [
                { ...combermereOsm, name: 'North Hall', osmId: '1' },
                { ...combermereOsm, name: 'South Hall', osmId: '2' },
            ],
        });
        expect(choice.outcome).toBe('choice');
        expect(choice.candidates).toHaveLength(2);
        const place = readCustomerPlace({ venue_certainty: 'unknown' }, 'ceremony');
        expect(planLocationResearch({ customer: place, libraryRows: [combermereLibrary()], osmResults: [combermereOsm] }).outcome).toBe('unknown');
    });

    it('verifies only when the stored name, postcode and pin already agree', () => {
        const plan = planLocationResearch({
            customer: { role: 'ceremony', kind: 'venue', text: 'Combermere Abbey', name: 'Combermere Abbey', address: 'SY13 4AJ', postcode: 'SY13 4AJ', lat: null, lng: null },
            libraryRows: [combermereLibrary({ lat: 52.9929, lng: -2.6164 })],
            osmResults: [combermereOsm],
        });
        expect(plan.identityStatus).toBe('verified');
    });

    it('prefers the current Commons photograph over a dated engraving', () => {
        const photo = chooseCommonsPhoto('Combermere Abbey', [
            { title: 'File:Combermere Abbey 1829.jpg', url: 'https://example/old.jpg', author: 'John', license: 'Public domain', sourceUrl: 'https://commons.example/old', mime: 'image/jpeg' },
            { title: 'File:Combermere Abbey.jpg', url: 'https://example/now.jpg', author: 'Espresso Addict', license: 'CC BY-SA 2.5', sourceUrl: 'https://commons.example/now', mime: 'image/jpeg' },
            { title: 'File:Combermere Abbey.jpg', url: 'https://example/blocked.jpg', author: 'X', license: 'All rights reserved', sourceUrl: 'https://example/blocked', mime: 'image/jpeg' },
        ]);
        expect(photo?.url).toBe('https://example/now.jpg');
        expect(photo?.license).toBe('CC BY-SA 2.5');
    });
});
