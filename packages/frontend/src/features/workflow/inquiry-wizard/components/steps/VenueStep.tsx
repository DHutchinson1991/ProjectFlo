"use client";

import React, { useState, useCallback, useRef, useEffect } from "react";
import { Box, Typography } from "@mui/material";
import { alpha, keyframes } from "@mui/material/styles";
import { CheckCircle as CheckCircleIcon, EditLocationAlt as ChangeIcon, Public as GlobeIcon } from "@mui/icons-material";
import dynamic from "next/dynamic";
import { C } from '../../constants/wizard-config';
import { fadeInUp } from '../../constants/animations';
import { NACtx, NominatimResult } from '../../types';
import { searchNominatim, formatShortAddress } from '../../selectors/wizard-navigation';
import { locationFields, type LocationChoice } from '../../selectors/location-answers';
import { VenueSelectedView } from "../VenueSelectedView";
import { VenueSearchMode } from "../VenueSearchMode";
import { Chp } from "../SelectionChip";

const UKRegionMap = dynamic(() => import("../UKRegionMap"), { ssr: false });

const mapFadeIn = keyframes`
    from { opacity: 0; transform: scale(0.97); }
    to   { opacity: 1; transform: scale(1); }
`;

const CHOICES: { key: LocationChoice; label: string; emoji: string }[] = [
    { key: "venue", label: "I know the venue", emoji: "📍" },
    { key: "area", label: "I know roughly where", emoji: "🗺️" },
    { key: "unknown", label: "We haven't decided yet", emoji: "❓" },
];

export default function VenueScreen({ ctx, place = "ceremony" }: { ctx: NACtx; place?: "ceremony" | "reception" }) {
    const { eventConfig, responses, handleChange } = ctx;
    const fields = locationFields(place);
    const choice = (responses[fields.choice] as LocationChoice) || "";
    const title = place === "reception" ? "Where's the reception?" : eventConfig.venueLabel;

    const hasVenueSelected = choice === "venue" && !!(responses[fields.lat] && responses[fields.lng]);
    const hasRegion = choice === "area" && !!responses[fields.region];

    const [venueQuery, setVenueQuery] = useState(
        (responses[fields.name] as string) || (responses[fields.details] as string) || "",
    );
    const [venueResults, setVenueResults] = useState<NominatimResult[]>([]);
    const [venueLoading, setVenueLoading] = useState(false);
    const [venueDropdownOpen, setVenueDropdownOpen] = useState(false);
    const debounce = useRef<number | null>(null);
    const satPreloadRef = useRef<string>("");

    const clearPlace = useCallback(() => {
        handleChange(fields.name, "");
        handleChange(fields.details, "");
        handleChange(fields.address, "");
        handleChange(fields.lat, null);
        handleChange(fields.lng, null);
        handleChange(fields.region, null);
        setVenueQuery("");
        setVenueResults([]);
        setVenueDropdownOpen(false);
    }, [fields, handleChange]);

    const choose = useCallback((next: LocationChoice) => {
        clearPlace();
        handleChange(fields.choice, next);
        handleChange(fields.certainty, next === "unknown" ? "unknown" : null);
    }, [clearPlace, fields, handleChange]);

    const handleSearch = useCallback((q: string) => {
        setVenueQuery(q);
        handleChange(fields.name, q);
        handleChange(fields.details, q);
        handleChange(fields.address, "");
        handleChange(fields.lat, null);
        handleChange(fields.lng, null);
        handleChange(fields.region, null);
        handleChange(fields.certainty, q.trim() ? "proposed" : null);
        if (debounce.current) clearTimeout(debounce.current);
        if (q.length < 3) { setVenueResults([]); setVenueDropdownOpen(false); return; }
        setVenueLoading(true);
        debounce.current = window.setTimeout(async () => {
            const r = await searchNominatim(q);
            setVenueResults(r);
            setVenueDropdownOpen(r.length > 0);
            setVenueLoading(false);
        }, 500);
    }, [fields, handleChange]);

    const buildSatUrl = useCallback((lat: number, lng: number) =>
        `https://server.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/export?bbox=${lng - 0.08},${lat - 0.045},${lng + 0.08},${lat + 0.045}&bboxSR=4326&size=400,225&imageSR=4326&f=image`, []);

    const handleSelect = useCallback((r: NominatimResult) => {
        const short = formatShortAddress(r);
        const name = r.name || r.display_name.split(",")[0].trim();
        setVenueQuery(name);
        handleChange(fields.name, name);
        handleChange(fields.details, short);
        handleChange(fields.address, r.display_name);
        handleChange(fields.lat, parseFloat(r.lat));
        handleChange(fields.lng, parseFloat(r.lon));
        handleChange(fields.region, null);
        handleChange(fields.certainty, "confirmed");
        setVenueDropdownOpen(false);
        const url = buildSatUrl(parseFloat(r.lat), parseFloat(r.lon));
        satPreloadRef.current = url;
        const img = new Image();
        img.onload = () => setSatLoaded(true);
        img.src = url;
    }, [buildSatUrl, fields, handleChange]);

    const handleClear = useCallback(() => {
        clearPlace();
        handleChange(fields.certainty, null);
    }, [clearPlace, fields.certainty, handleChange]);

    const venueLat = Number(responses[fields.lat]);
    const venueLng = Number(responses[fields.lng]);
    const satBg = hasVenueSelected ? buildSatUrl(venueLat, venueLng) : "";
    const subtitle = hasVenueSelected
        ? "Great choice! Here’s your venue on the map."
        : hasRegion
            ? "We’ll use this to estimate travel for the crew."
            : choice === "unknown"
                ? "You can tell us the place later."
                : "This helps us plan travel and logistics for the crew";

    const [satLoaded, setSatLoaded] = useState(false);
    useEffect(() => {
        if (!satBg) { setSatLoaded(false); return; }
        if (satPreloadRef.current === satBg) return;
        const img = new Image();
        img.onload = () => setSatLoaded(true);
        img.src = satBg;
        return () => { img.onload = null; };
    }, [satBg]);

    if (hasVenueSelected) {
        return (
            <VenueSelectedView
                venueName={(responses[fields.name] as string) || (responses[fields.details] as string) || ""}
                venueDetails={(responses[fields.details] as string) || ""}
                venueLat={venueLat}
                venueLng={venueLng}
                satBg={satBg}
                satLoaded={satLoaded}
                handleClear={handleClear}
            />
        );
    }

    return (
        <Box sx={{
            display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
            py: { xs: 3, md: 5 }, maxWidth: 620, mx: "auto", width: "100%",
        }}>
            <Box sx={{ textAlign: "center", mb: 1 }}>
                <Typography sx={{
                    fontSize: { xs: "1.6rem", md: "2.2rem" }, fontWeight: 200, color: C.text,
                    letterSpacing: "-0.02em", lineHeight: 1.15,
                }}>
                    {title}
                </Typography>
                <Typography sx={{
                    color: alpha(C.muted, 0.7), fontSize: "0.88rem", mt: 1.2,
                    maxWidth: 440, mx: "auto", lineHeight: 1.6,
                }}>
                    {subtitle}
                </Typography>
            </Box>

            <Box sx={{ display: "flex", gap: 1.5, justifyContent: "center", flexWrap: "wrap", width: "100%" }}>
                {CHOICES.map((item) => (
                    <Chp key={item.key} label={item.label} emoji={item.emoji} wide
                        selected={choice === item.key}
                        onClick={() => choose(item.key)} />
                ))}
            </Box>

            <Box sx={{ width: "100%", animation: `${fadeInUp} 0.35s ease-out 0.1s both` }}>
                {hasRegion ? (
                    <Box sx={{ borderRadius: "22px", overflow: "hidden", bgcolor: alpha(C.card, 0.55), border: `1.5px solid ${alpha("#38bdf8", 0.25)}`, animation: `${mapFadeIn} 0.4s ease-out both` }}>
                        <Box sx={{ px: 3, py: 3, display: "flex", alignItems: "center", gap: 1.5 }}>
                            <Box sx={{ width: 48, height: 48, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: `linear-gradient(135deg, ${alpha("#38bdf8", 0.15)}, ${alpha("#818cf8", 0.1)})` }}>
                                <GlobeIcon sx={{ color: "#38bdf8", fontSize: 24 }} />
                            </Box>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography sx={{ color: alpha(C.muted, 0.5), fontSize: "0.68rem", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", mb: 0.3 }}>General area</Typography>
                                <Typography sx={{ color: C.text, fontWeight: 600, fontSize: "1.15rem", lineHeight: 1.3 }}>{responses[fields.region] as string}</Typography>
                            </Box>
                            <CheckCircleIcon sx={{ color: "#38bdf8", fontSize: 22, flexShrink: 0 }} />
                        </Box>
                        <Box onClick={() => { handleChange(fields.region, null); handleChange(fields.certainty, null); }} sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 0.8, py: 1.5, cursor: "pointer", borderTop: `1px solid ${alpha(C.border, 0.15)}`, "&:hover .change-text": { color: C.accent } }}>
                            <ChangeIcon sx={{ fontSize: 16, color: alpha(C.muted, 0.45) }} />
                            <Typography className="change-text" sx={{ color: alpha(C.muted, 0.45), fontSize: "0.78rem", fontWeight: 500 }}>Change location</Typography>
                        </Box>
                    </Box>
                ) : choice === "venue" ? (
                    <VenueSearchMode
                        venueQuery={venueQuery}
                        venueResults={venueResults}
                        venueLoading={venueLoading}
                        venueDropdownOpen={venueDropdownOpen}
                        setVenueDropdownOpen={setVenueDropdownOpen}
                        handleSearch={handleSearch}
                        handleSelect={handleSelect}
                        handleClear={handleClear}
                    />
                ) : choice === "area" ? (
                    <Box>
                        <Typography sx={{ color: alpha(C.muted, 0.6), fontSize: "0.85rem", textAlign: "center", mb: 2, lineHeight: 1.5 }}>
                            Tap the map to pick the general area
                        </Typography>
                        <UKRegionMap
                            onRegionSelect={(name) => {
                                handleChange(fields.region, name);
                                handleChange(fields.name, "");
                                handleChange(fields.details, "");
                                handleChange(fields.address, "");
                                handleChange(fields.lat, null);
                                handleChange(fields.lng, null);
                                handleChange(fields.certainty, "area");
                            }}
                        />
                    </Box>
                ) : null}
            </Box>
        </Box>
    );
}
