"use client";

import React from "react";
import { Box, Typography, Stack } from "@mui/material";
import { alpha } from "@mui/material/styles";
import CameraAltOutlinedIcon from "@mui/icons-material/CameraAltOutlined";
import PersonOutlineOutlinedIcon from "@mui/icons-material/PersonOutlineOutlined";
import AccessTimeOutlinedIcon from "@mui/icons-material/AccessTimeOutlined";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import { C, glassSx } from '../../constants/wizard-config';
import { NACtx, ScreenId } from '../../types';
import { Q } from '../QuestionWrapper';
import type { ServicePackage, ServicePackageItem } from '@/features/catalog/packages/types/service-package.types';
import { formatCurrency } from '@projectflo/shared';
import { recommendPackages } from '../../selectors/package-recommendation';

// Backend may inject pricing fields at runtime
type EnrichedPackage = ServicePackage & {
    _tax?: { rate: number; amount: number; totalWithTax: number } | null;
    _totalCost?: number;
    _equipmentCounts?: { cameras?: number; audio?: number };
    _crewCount?: number;
    _crewHours?: number;
    _deliverableNames?: string[];
    _missingRateCount?: number;
};

function StatChip({ icon, label, active }: { icon: React.ReactNode; label: string; active: boolean }) {
    return (
        <Box sx={{
            display: "inline-flex", alignItems: "center", gap: 0.6,
            px: 1.1, py: 0.45, borderRadius: 1.5,
            bgcolor: active ? alpha(C.accent, 0.13) : alpha(C.border, 0.22),
            border: `1px solid ${active ? alpha(C.accent, 0.28) : alpha(C.border, 0.45)}`,
        }}>
            <Box sx={{ color: active ? C.accent : alpha(C.text, 0.45), display: "flex", alignItems: "center" }}>{icon}</Box>
            <Typography sx={{ color: active ? alpha(C.text, 0.88) : alpha(C.text, 0.52), fontSize: "0.68rem", fontWeight: 600 }}>{label}</Typography>
        </Box>
    );
}

export default function PackagesScreen({ ctx }: { ctx: NACtx }) {
    const { responses, handleChange, filteredPackages, slotLabels, currency } = ctx;
    const selectedPkg = responses.selected_package;
    const recommendation = recommendPackages({
        packages: filteredPackages.map((pkg) => {
            const price = Number((pkg as EnrichedPackage)._totalCost);
            return { id: pkg.id, name: pkg.name, price: price > 0 ? price : null };
        }),
        budgetLabel: typeof responses.budget_range === 'string' ? responses.budget_range : null,
        formatPrice: (amount) => formatCurrency(amount, currency),
    });
    const packagesById = new Map(filteredPackages.map((pkg) => [pkg.id, pkg]));
    const ordered = recommendation.packages
        .map((item) => ({ item, pkg: packagesById.get(item.id) }))
        .filter((row): row is { item: typeof recommendation.packages[number]; pkg: typeof filteredPackages[number] } => Boolean(row.pkg));

    return (
        <Q title={recommendation.headline} subtitle={recommendation.explanation}>
            {ordered.length > 0 ? (
                <Box sx={{
                    display: "grid",
                    gridTemplateColumns: {
                        xs: "1fr",
                        sm: ordered.length === 1 ? "minmax(0,480px)" : "repeat(2, 1fr)",
                        md: ordered.length >= 3 ? "repeat(3, 1fr)" : `repeat(${ordered.length}, 1fr)`,
                    },
                    gap: 2.5, maxWidth: 1060, mx: "auto",
                    alignItems: "stretch",
                }}>
                    {ordered.map(({ pkg, item }) => {
                        const epkg = pkg as EnrichedPackage;
                        const isSel = selectedPkg === String(pkg.id);
                        const overBudget = item.withinBudget === false;
                        const bestFit = recommendation.outcome === 'strong_match' && recommendation.recommendedId === pkg.id;
                        const tier = slotLabels.get(pkg.id);
                        const items = pkg.contents?.items ?? [];
                        const hours = Number(epkg._crewHours ?? 0);
                        const cameras = epkg._equipmentCounts?.cameras ?? 0;
                        const audio = epkg._equipmentCounts?.audio ?? 0;
                        const crewCount = epkg._crewCount ?? 0;
                        const missingRate = epkg._missingRateCount ?? 0;
                        const filmNames = epkg._deliverableNames ?? [];
                        const serviceItems = items.filter((it: ServicePackageItem) => it.type === "service");

                        return (
                            <Box key={pkg.id} onClick={() => handleChange("selected_package", String(pkg.id))} sx={{
                                ...glassSx, p: 0, cursor: "pointer", overflow: "hidden", position: "relative",
                                display: "flex", flexDirection: "column",
                                opacity: overBudget ? 0.55 : 1,
                                borderColor: isSel ? alpha(C.accent, 0.5) : undefined,
                                bgcolor: isSel ? alpha(C.accent, 0.06) : undefined,
                                transition: "all 0.25s cubic-bezier(.4,0,.2,1)",
                                "&:hover": { borderColor: alpha(C.accent, 0.35), transform: "translateY(-4px)", opacity: 1, boxShadow: `0 8px 32px ${alpha(C.accent, 0.12)}` },
                            }}>
                                {/* Top accent bar */}
                                <Box sx={{ height: 3, background: isSel ? `linear-gradient(90deg, ${C.gradient1}, ${C.gradient2})` : alpha(C.border, 0.3) }} />

                                <Box sx={{ p: 3, display: "flex", flexDirection: "column", flex: 1 }}>
                                    {/* Tier badge + radio */}
                                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1.5 }}>
                                        {bestFit ? (
                                            <Box sx={{ px: 1.5, py: 0.4, borderRadius: 8, bgcolor: alpha(C.accent, 0.12), display: "inline-flex" }}>
                                                <Typography sx={{ color: C.accent, fontSize: "0.62rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>Fits your range</Typography>
                                            </Box>
                                        ) : tier ? (
                                            <Box sx={{ px: 1.5, py: 0.4, borderRadius: 8, bgcolor: alpha(C.accent, 0.12), display: "inline-flex" }}>
                                                <Typography sx={{ color: C.accent, fontSize: "0.62rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>{tier}</Typography>
                                            </Box>
                                        ) : <Box />}
                                        <Box sx={{
                                            width: 22, height: 22, borderRadius: "50%", flexShrink: 0,
                                            border: `2px solid ${isSel ? C.accent : C.border}`,
                                            bgcolor: isSel ? C.accent : "transparent",
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            transition: "all 0.2s",
                                        }}>
                                            {isSel && <Box sx={{ width: 8, height: 8, bgcolor: "#fff", borderRadius: "50%" }} />}
                                        </Box>
                                    </Box>

                                    {/* Package name */}
                                    <Typography sx={{ color: C.text, fontSize: "1.05rem", fontWeight: 600, lineHeight: 1.3, mb: 1.5 }}>{pkg.name}</Typography>

                                    {/* Stat chips: cameras · crew · audio · hours */}
                                    {(cameras > 0 || audio > 0 || hours > 0 || crewCount > 0 || missingRate > 0) && (
                                        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.7, mb: 2 }}>
                                            {cameras > 0 && (
                                                <StatChip icon={<CameraAltOutlinedIcon sx={{ fontSize: "0.8rem" }} />} label={`${cameras} Camera${cameras !== 1 ? "s" : ""}`} active={isSel} />
                                            )}
                                            {crewCount > 0 && (
                                                <StatChip icon={<PersonOutlineOutlinedIcon sx={{ fontSize: "0.8rem" }} />} label={`${crewCount} Crew`} active={isSel} />
                                            )}
                                            {missingRate > 0 && (
                                                <StatChip icon={<PersonOutlineOutlinedIcon sx={{ fontSize: "0.8rem" }} />} label="Missing rate" active={isSel} />
                                            )}
                                            {audio > 0 && (
                                                <StatChip icon={<MicNoneOutlinedIcon sx={{ fontSize: "0.8rem" }} />} label={`${audio} Audio`} active={isSel} />
                                            )}
                                            {hours > 0 && (
                                                <StatChip icon={<AccessTimeOutlinedIcon sx={{ fontSize: "0.8rem" }} />} label={`${hours} hrs`} active={isSel} />
                                            )}
                                        </Box>
                                    )}

                                    <Box sx={{ borderTop: `1px solid ${alpha(C.border, 0.4)}`, mb: 2 }} />

                                    {/* WHAT WE FILM – service items */}
                                    {serviceItems.length > 0 && (
                                        <Box sx={{ mb: 2 }}>
                                            <Typography sx={{ color: alpha(C.muted, 0.7), fontSize: "0.59rem", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", mb: 1 }}>
                                                What we film
                                            </Typography>
                                            <Stack spacing={0.55}>
                                                {serviceItems.slice(0, 4).map((item: ServicePackageItem, i: number) => (
                                                    <Box key={i} sx={{ display: "flex", alignItems: "center", gap: 0.9 }}>
                                                        <Box sx={{ width: 4, height: 4, borderRadius: "50%", bgcolor: isSel ? alpha(C.accent, 0.7) : alpha(C.text, 0.2), flexShrink: 0 }} />
                                                        <Typography sx={{ color: alpha(C.text, 0.62), fontSize: "0.73rem", lineHeight: 1.4 }}>{item.description}</Typography>
                                                    </Box>
                                                ))}
                                                {serviceItems.length > 4 && (
                                                    <Typography sx={{ color: alpha(C.muted, 0.55), fontSize: "0.66rem", pl: 1.5 }}>+{serviceItems.length - 4} more</Typography>
                                                )}
                                            </Stack>
                                        </Box>
                                    )}

                                    {filmNames.length > 0 && (
                                        <Box sx={{ mb: 2 }}>
                                            <Typography sx={{ color: alpha(C.muted, 0.7), fontSize: "0.59rem", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", mb: 1 }}>
                                                Films delivered
                                            </Typography>
                                            <Stack spacing={0.55}>
                                                {filmNames.slice(0, 4).map((name) => (
                                                    <Box key={name} sx={{ display: "flex", alignItems: "center", gap: 0.9 }}>
                                                        <Box sx={{ width: 4, height: 4, borderRadius: "50%", bgcolor: isSel ? alpha(C.gradient2, 0.8) : alpha(C.text, 0.2), flexShrink: 0 }} />
                                                        <Typography sx={{ color: alpha(C.text, 0.62), fontSize: "0.73rem", lineHeight: 1.4 }}>{name}</Typography>
                                                    </Box>
                                                ))}
                                                {filmNames.length > 4 && (
                                                    <Typography sx={{ color: alpha(C.muted, 0.55), fontSize: "0.66rem", pl: 1.5 }}>+{filmNames.length - 4} more films</Typography>
                                                )}
                                            </Stack>
                                        </Box>
                                    )}

                                    {filmNames.length === 0 && serviceItems.length === 0 && items.length > 0 && (
                                        <Box sx={{ mb: 2 }}>
                                            <Stack spacing={0.55}>
                                                {items.slice(0, 6).map((item: ServicePackageItem, i: number) => (
                                                    <Box key={i} sx={{ display: "flex", alignItems: "center", gap: 0.9 }}>
                                                        <Box sx={{ width: 4, height: 4, borderRadius: "50%", bgcolor: isSel ? C.accent : alpha(C.text, 0.2), flexShrink: 0 }} />
                                                        <Typography sx={{ color: alpha(C.text, 0.62), fontSize: "0.73rem", lineHeight: 1.4 }}>{item.description}</Typography>
                                                    </Box>
                                                ))}
                                                {items.length > 6 && (
                                                    <Typography sx={{ color: alpha(C.muted, 0.55), fontSize: "0.66rem", pl: 1.5 }}>+{items.length - 6} more included</Typography>
                                                )}
                                            </Stack>
                                        </Box>
                                    )}

                                    {/* Spacer pushes price to bottom */}
                                    <Box sx={{ flex: 1, minHeight: 8 }} />

                                    {/* Price at bottom */}
                                    <Box sx={{ borderTop: `1px solid ${alpha(C.border, 0.4)}`, pt: 2 }}>
                                        {item.note && (
                                        <Typography sx={{ color: overBudget ? "#fbbf24" : item.withinBudget === true ? C.success : C.muted, fontSize: "0.67rem", fontWeight: 600, mb: 0.4 }}>{item.note}</Typography>
                                    )}
                                    <Typography sx={{
                                        fontSize: item.price != null ? "1.7rem" : "1rem", fontWeight: 700, lineHeight: 1.2,
                                        background: item.price != null ? `linear-gradient(135deg, ${C.gradient1}, ${C.gradient2})` : undefined,
                                        backgroundClip: item.price != null ? "text" : undefined,
                                        WebkitBackgroundClip: item.price != null ? "text" : undefined,
                                        WebkitTextFillColor: item.price != null ? "transparent" : undefined,
                                        color: item.price != null ? undefined : C.muted,
                                    }}>{item.price != null ? formatCurrency(item.price, currency) : "Price not declared"}</Typography>
                                    </Box>
                                </Box>
                            </Box>
                        );
                    })}
                </Box>
            ) : null}

            {/* Decide later + Build your own */}
            <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1.5, mt: 3 }}>
                <Box onClick={() => handleChange("selected_package", "none")} sx={{
                    display: "inline-flex", alignItems: "center", gap: 1, px: 3, py: 1.2, borderRadius: 12,
                    cursor: "pointer", border: `1px solid ${selectedPkg === "none" ? alpha(C.accent, 0.4) : alpha(C.border, 0.5)}`,
                    bgcolor: selectedPkg === "none" ? alpha(C.accent, 0.08) : "transparent",
                    transition: "all 0.2s",
                    "&:hover": { borderColor: alpha(C.accent, 0.3), bgcolor: alpha(C.accent, 0.04) },
                }}>
                    <Typography sx={{ fontSize: "0.85rem" }}>{"🤔"}</Typography>
                    <Typography sx={{ color: selectedPkg === "none" ? C.text : C.muted, fontSize: "0.82rem", fontWeight: 500 }}>Decide later</Typography>
                </Box>
                <Typography onClick={() => {
                    handleChange("package_path", "build");
                    ctx.goTo("builder" as ScreenId);
                }} sx={{
                    color: C.muted, fontSize: "0.8rem", cursor: "pointer",
                    "&:hover": { color: C.accent }, transition: "color 0.2s",
                }}>
                    None of these quite right? <Box component="span" sx={{ color: C.accent, fontWeight: 600 }}>Build your own →</Box>
                </Typography>
                <Typography onClick={() => {
                    handleChange("package_path", "assist");
                    ctx.goTo("bespoke_brief" as ScreenId);
                }} sx={{
                    color: C.muted, fontSize: "0.8rem", cursor: "pointer",
                    "&:hover": { color: C.accent }, transition: "color 0.2s",
                }}>
                    Or <Box component="span" sx={{ color: C.accent, fontWeight: 600 }}>design it with us →</Box>
                </Typography>
            </Box>
        </Q>
    );
}
