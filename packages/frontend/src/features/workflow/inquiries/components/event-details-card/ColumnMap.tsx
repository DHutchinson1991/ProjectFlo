'use client';

import React from 'react';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL } from '@/features/workflow/locations/map-tiles';
import { useLeafletStyles } from '@/shared/maps/useLeafletStyles';

delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;

const pin = new L.Icon({
    iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png',
    shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41],
});

function FitBounds({ bounds }: { bounds: [[number, number], [number, number]] }) {
    const map = useMap();
    React.useEffect(() => {
        map.fitBounds(bounds, { padding: [16, 16] });
    }, [map, bounds]);
    return null;
}

export default function ColumnMap({
    lat,
    lng,
    bounds,
    showPin,
}: {
    lat: number | null;
    lng: number | null;
    bounds: { south: number; north: number; west: number; east: number } | null;
    showPin: boolean;
}) {
    useLeafletStyles();
    const center: [number, number] = showPin && lat != null && lng != null
        ? [lat, lng]
        : bounds
            ? [(bounds.south + bounds.north) / 2, (bounds.west + bounds.east) / 2]
            : [52.7, -2.5];
    const fit = bounds && !showPin
        ? [[bounds.south, bounds.west], [bounds.north, bounds.east]] as [[number, number], [number, number]]
        : null;
    return (
        <MapContainer center={center} zoom={showPin ? 15 : 9} style={{ height: 220, width: '100%' }} scrollWheelZoom>
            <TileLayer url={MAP_TILE_URL} attribution={MAP_TILE_ATTRIBUTION} />
            {showPin && lat != null && lng != null && <Marker position={[lat, lng]} icon={pin} />}
            {fit && <FitBounds bounds={fit} />}
        </MapContainer>
    );
}
