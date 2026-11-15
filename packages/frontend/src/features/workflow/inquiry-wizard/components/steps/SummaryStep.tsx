"use client";

import React from "react";
import { Box, Typography, Stack, Switch, IconButton, CircularProgress, Divider } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { Edit as EditIcon } from "@mui/icons-material";
import { C, glassSx } from '../../constants/wizard-config';
import { NACtx, ScreenId } from '../../types';
import { formatNiceDate } from '../../selectors/wizard-navigation';
import { ceremonySummary, receptionSummary } from '../../selectors/location-answers';
import { customerGuestLabel } from '../../selectors/guest-answers';
import { Q } from '../QuestionWrapper';
import type { ServicePackage } from '@/features/catalog/packages/types/service-package.types';
import type { EventType, EventTypeDay, EventDayActivity } from '@/features/catalog/package-templates/types';
import { formatCurrency } from '@projectflo/shared';
import { recommendPackages } from '../../selectors/package-recommendation';
import { offerPrice } from '../../selectors/package-offer';
import {
    readBlueprintName,
    readBlueprintVersionId,
    readSelectedBlueprintActivityIds,
} from '../../utils/builder-blueprint-responses';

type EnrichedPackage = ServicePackage & {
    _tax?: { rate: number; amount: number; totalWithTax: number } | null;
    _totalCost?: number;
};

export default function SummaryScreen({ ctx }: { ctx: NACtx }) {
    const {
        responses, eventConfig, eventType, filteredPackages, currency,
        linkedInquiryId, createInquiry, setCreateInquiry, goTo,
        priceEstimate, priceLoading, paymentSchedules,
    } = ctx;

    const selectedPkg = filteredPackages.find((p) => String(p.id) === responses.selected_package);

    const Section = ({
        icon, label, editTo, children,
    }: { icon: string; label: string; editTo: ScreenId; children: React.ReactNode }) => (
        <Box sx={{ ...glassSx, p: 3, position: "relative" }}>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1.5 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography sx={{ fontSize: "1.1rem" }}>{icon}</Typography>
                    <Typography sx={{ color: C.accent, fontSize: "0.68rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>{label}</Typography>
                </Box>
                <IconButton size="small" onClick={() => goTo(editTo)} sx={{ color: C.muted, "&:hover": { color: C.text } }}>
                    <EditIcon sx={{ fontSize: 16 }} />
                </IconButton>
            </Box>
            {children}
        </Box>
    );

    const Val = ({ label, value }: { label: string; value: string | undefined | null }) => {
        if (!value) return null;
        return (
            <Box sx={{ display: "flex", justifyContent: "space-between", py: 0.5 }}>
                <Typography sx={{ color: C.muted, fontSize: "0.8rem" }}>{label}</Typography>
                <Typography sx={{ color: C.text, fontSize: "0.8rem", fontWeight: 500, textAlign: "right", maxWidth: "60%" }}>{value}</Typography>
            </Box>
        );
    };

    /* helpers for custom package summary */
    const getActivitiesLabel = (): string | undefined => {
        if (readBlueprintVersionId(responses)) {
            const name = readBlueprintName(responses);
            const count = readSelectedBlueprintActivityIds(responses).length;
            if (!count) return name ? `${name} (no activities selected)` : undefined;
            return name
                ? `${name} — ${count} activit${count === 1 ? "y" : "ies"}`
                : `${count} blueprint activit${count === 1 ? "y" : "ies"}`;
        }
        const ids: number[] = (responses.builder_activities as number[]) || [];
        const etName = String(responses.event_type || "").toLowerCase();
        const et = ctx.eventTypes.find((e: EventType) => e.name?.toLowerCase() === etName);
        if (!et?.event_days?.length) return ids.length ? `${ids.length} selected` : undefined;
        const day = et.event_days.sort((a: EventTypeDay, b: EventTypeDay) => (a.order_index ?? 0) - (b.order_index ?? 0))[0];
        const presets: EventDayActivity[] = day?.event_day_template?.activity_presets || [];
        return presets.filter((p: EventDayActivity) => ids.includes(p.id)).map((p: EventDayActivity) => p.name).join(", ") || undefined;
    };

    const getCoverageLabel = (): string | undefined => {
        const ids: number[] = (responses.builder_activities as number[]) || [];
        const etName = String(responses.event_type || "").toLowerCase();
        const et = ctx.eventTypes.find((e: EventType) => e.name?.toLowerCase() === etName);
        if (!et?.event_days?.length) return undefined;
        const day = et.event_days.sort((a: EventTypeDay, b: EventTypeDay) => (a.order_index ?? 0) - (b.order_index ?? 0))[0];
        const presets: EventDayActivity[] = day?.event_day_template?.activity_presets || [];
        const mins = presets.filter((p: EventDayActivity) => ids.includes(p.id)).reduce((s: number, p: EventDayActivity) => s + (p.default_duration_minutes || 60), 0);
        const hrs = Math.round((mins / 60) * 2) / 2;
        return hrs > 0 ? `~${hrs} hours` : undefined;
    };

    const getFilmsLabel = (): string | undefined => {
        const films: Array<{ type: string; activityPresetId?: number; activityName?: string }> = (responses.builder_films as Array<{ type: string; activityPresetId?: number; activityName?: string }>) || [];
        if (!films.length) return undefined;
        return films.map((f) =>
            f.type === "ACTIVITY" ? `${f.activityName} Film` : f.type === "FEATURE" ? "Feature Film" : "Highlight Reel"
        ).join(", ");
    };

    const pkgPrice = (): number | null => {
        if (!selectedPkg) return null;
        return offerPrice((selectedPkg as EnrichedPackage)._totalCost);
    };
    const partnerName = [responses.partner_first_name, responses.partner_last_name].filter(Boolean).join(" ");
    const coupleName = [
        [responses.bride_first_name, responses.bride_last_name].filter(Boolean).join(" "),
        [responses.groom_first_name, responses.groom_last_name].filter(Boolean).join(" "),
        [responses.bride2_first_name, responses.bride2_last_name].filter(Boolean).join(" "),
        [responses.groom2_first_name, responses.groom2_last_name].filter(Boolean).join(" "),
    ].filter(Boolean).join(" and ");
    const recommendation = responses.package_path === "pick"
        ? recommendPackages({
            packages: filteredPackages.map((pkg) => ({
                id: pkg.id,
                name: pkg.name,
                price: offerPrice((pkg as EnrichedPackage)._totalCost),
            })),
            budgetLabel: typeof responses.budget_range === "string" ? responses.budget_range : null,
            formatPrice: (amount) => formatCurrency(amount, currency),
        })
        : null;
    const paymentName = paymentSchedules?.find((plan) => plan.id === Number(responses.payment_schedule_template_id))?.name;

    return (
        <Q title="Review your answers" subtitle="Make sure everything looks right before you submit">
            <Stack spacing={2} sx={{ width: "100%" }}>
                {/* Event */}
                <Section icon="🎉" label="Your Event" editTo="event_type">
                    <Val label="Event" value={responses.event_type} />
                    <Val label="Date" value={
                        responses.date_state === "unknown"
                            ? "Not decided yet"
                            : responses.wedding_date_approx
                                ? `${responses.wedding_date_approx} (approx)`
                                : formatNiceDate(responses.wedding_date)
                    } />
                    <Val label="Guests" value={customerGuestLabel(responses)} />
                    {eventConfig.showPartner && <Val label="Partner" value={partnerName} />}
                    {responses.getting_married === "no" && <Val label="Couple" value={coupleName} />}
                    {eventType === "birthday" && responses.is_birthday_person === "no" && (
                        <>
                            <Val label="Birthday person" value={responses.birthday_person_name} />
                            <Val label="Relation" value={responses.birthday_relation} />
                        </>
                    )}
                    <Val label="Venue" value={ceremonySummary(responses) || responses.venue_details} />
                    {String(eventType || "").toLowerCase() === "wedding" && (
                        <Val label="Reception" value={receptionSummary(responses)} />
                    )}
                </Section>

                {/* Package or Custom */}
                {responses.package_path === "pick" ? (
                    <Section icon="📦" label="Your Package" editTo="packages">
                        <Val label="Budget" value={responses.budget_range} />
                        <Val label="Package" value={
                            selectedPkg
                                ? `${selectedPkg.name}${pkgPrice() != null ? ` \u2014 ${formatCurrency(pkgPrice() as number, currency)}` : " \u2014 price not declared"}`
                                : responses.selected_package === "none" ? "Decide later" : "No package selected"
                        } />
                        {recommendation && <Val label="Comparison" value={recommendation.explanation} />}
                        <Val label="Payment preference" value={paymentName} />
                    </Section>
                ) : responses.package_path === "assist" ? (
                    <Section icon="✏️" label="Design it with us" editTo="bespoke_brief">
                        <Val label="Brief" value={responses.bespoke_brief} />
                        <Val label="Payment preference" value={paymentName} />
                    </Section>
                ) : (
                    <Section icon="🎨" label="Your Custom Package" editTo="builder">
                        <Val
                            label={readBlueprintVersionId(responses) ? "Blueprint" : "Activities"}
                            value={getActivitiesLabel()}
                        />
                        <Val label="Coverage" value={getCoverageLabel()} />
                        <Val label="Films" value={getFilmsLabel()} />
                        <Val label="Videographers" value={responses.operator_count ? String(responses.operator_count) : undefined} />
                        <Val label="Cameras" value={responses.camera_count ? String(responses.camera_count) : undefined} />
                        <Val label="Payment preference" value={paymentName} />

                        {/* Price estimate */}
                        {priceLoading && (
                            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1.5 }}>
                                <CircularProgress size={14} sx={{ color: C.accent }} />
                                <Typography sx={{ color: C.muted, fontSize: "0.75rem" }}>Calculating estimate…</Typography>
                            </Box>
                        )}
                        {priceEstimate && !priceLoading && (
                            <Box sx={{ mt: 1.5 }}>
                                <Divider sx={{ borderColor: alpha(C.border, 0.4), mb: 1.5 }} />
                                <Typography sx={{ color: C.accent, fontSize: "0.68rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", mb: 1 }}>
                                    Estimated Investment
                                </Typography>
                                {priceEstimate.summary.equipmentCost > 0 && (
                                    <Val label="Equipment" value={formatCurrency(priceEstimate.summary.equipmentCost, currency)} />
                                )}
                                {priceEstimate.summary.crewCost > 0 && (
                                    <Val label="Crew" value={formatCurrency(priceEstimate.summary.crewCost, currency)} />
                                )}

                                <Box sx={{ display: "flex", justifyContent: "space-between", pt: 1, mt: 0.5, borderTop: `1px solid ${alpha(C.accent, 0.2)}` }}>
                                    <Typography sx={{ color: C.text, fontSize: "0.85rem", fontWeight: 700 }}>Estimated Total</Typography>
                                    <Typography sx={{ color: C.accent, fontSize: "0.85rem", fontWeight: 700 }}>
                                        {formatCurrency(priceEstimate.summary.subtotal, currency)}
                                    </Typography>
                                </Box>
                            </Box>
                        )}
                    </Section>
                )}

                {/* Additional */}
                <Section icon="📝" label="Additional" editTo="special">
                    <Val label="Special requests" value={responses.special_requests} />
                    <Val label="Found via" value={[responses.lead_source, responses.lead_source_details].filter(Boolean).join(" — ")} />
                </Section>

                {/* Call */}
                {responses.discovery_call_interest === "yes" && (
                    <Section icon="📞" label="Discovery Call" editTo="call_details">
                        <Val label="Method" value={responses.discovery_call_method} />
                        <Val label="Date" value={formatNiceDate(responses.discovery_call_date)} />
                        <Val label="Time" value={responses.discovery_call_time} />
                    </Section>
                )}

                {/* Contact */}
                <Section icon="👤" label="Your Details" editTo="contact">
                    <Val label="Name" value={[responses.contact_first_name, responses.contact_last_name].filter(Boolean).join(" ")} />
                    <Val label="Email" value={responses.contact_email} />
                    <Val label="Phone" value={responses.contact_phone} />
                </Section>

                {/* Create inquiry toggle */}
                {ctx.showCreateInquiryToggle && !linkedInquiryId && (
                    <Box sx={{ ...glassSx, p: 3, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <Box>
                            <Typography sx={{ color: C.text, fontSize: "0.85rem", fontWeight: 600 }}>Create Inquiry</Typography>
                            <Typography sx={{ color: C.muted, fontSize: "0.72rem", mt: 0.2 }}>Auto-create a sales inquiry from this</Typography>
                        </Box>
                        <Switch
                            checked={createInquiry}
                            onChange={(e) => setCreateInquiry(e.target.checked)}
                            size="small"
                            sx={{
                                "& .MuiSwitch-switchBase.Mui-checked": { color: C.accent },
                                "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": { bgcolor: C.accent },
                                "& .MuiSwitch-track": { bgcolor: alpha(C.border, 0.8) },
                            }}
                        />
                    </Box>
                )}
                {linkedInquiryId && (
                    <Box sx={{ ...glassSx, p: 3, bgcolor: alpha(C.success, 0.06), borderColor: alpha(C.success, 0.25) }}>
                        <Typography sx={{ color: C.success, fontSize: "0.85rem", fontWeight: 600 }}>Linked to Inquiry #{linkedInquiryId}</Typography>
                    </Box>
                )}
            </Stack>
        </Q>
    );
}
