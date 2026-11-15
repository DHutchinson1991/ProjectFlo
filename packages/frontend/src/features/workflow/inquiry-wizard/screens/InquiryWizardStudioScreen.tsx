"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Box, Typography, CircularProgress, Button } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { CheckCircle as CheckCircleIcon } from "@mui/icons-material";
import { useBrand } from "@/features/platform/brand";
import { DEFAULT_CURRENCY, formatCurrency } from '@projectflo/shared';
import { applyWizardAnswer, buildPackageSubmission, offerPrice } from '../selectors/package-offer';
import { contactPhone, contactReady } from '../selectors/contact-answers';
import { C, REQUIRED } from '../constants/wizard-config';
import { discoveryCallSelectionReady, submitFailureMessage, type AccountChoiceOption } from '../selectors/discovery-call-selection';
import { shimmer, scaleIn, subtleFloat } from '../constants/animations';
import { computeScreens } from '../selectors/wizard-navigation';
import { inquiryGuestCount } from '../selectors/guest-answers';
import { locationStepReady } from '../selectors/location-answers';
import type { AnyRecord, ScreenId, Direction } from '../types';
import type { InquiryWizardSubmissionPayload } from "../types";
import { inquiryWizardSubmissionsApi } from "../api";
import { useWizardStudioData } from "../hooks/useWizardStudioData";
import { useWizardComputed } from "../hooks/useWizardComputed";
import { useBuilderPackage } from "../hooks/useBuilderPackage";
import { canAdvanceBuilderStep1 } from "../utils/builder-blueprint-responses";
import {
    WizardLayout, WelcomeScreen, EventTypeScreen, DateScreen, GuestsScreen,
    YourNameScreen, YourRoleScreen, PartnerRoleScreen,
    PartnerScreen, BrideGroomNamesScreen, BirthdayContactScreen,
    VenueScreen, ReceptionPlaceScreen, ForkScreen, BudgetScreen,
    PackagesScreen, BespokeBriefScreen, BuilderScreen, PaymentTermsScreen, SpecialScreen, SourceScreen,
    CallOfferScreen, CallDetailsScreen, ContactScreen, SummaryScreen,
} from "../components";

export default function InquiryWizardStudioScreen() {
    const { currentBrand } = useBrand();
    const searchParams = useSearchParams();
    const linkedInquiryId = searchParams.get("inquiry") ? Number(searchParams.get("inquiry")) : null;

    const [currentScreenId, setCurrentScreenId] = useState<ScreenId>("welcome");
    const [direction, setDirection] = useState<Direction>("forward");
    const [responses, setResponses] = useState<AnyRecord>({});
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [createInquiry, setCreateInquiry] = useState(true);
    const [validationShake, setValidationShake] = useState(false);
    const [callSlots, setCallSlots] = useState<{ time: string; available: boolean }[]>([]);
    const [callSlotsLoading, setCallSlotsLoading] = useState(false);
    const [callSlotsDuration, setCallSlotsDuration] = useState(20);
    const [accountChoices, setAccountChoices] = useState<AccountChoiceOption[]>([]);
    const [chosenAccountId, setChosenAccountId] = useState<number | null>(null);
    const screensRef = useRef<ScreenId[]>([]);
    const currentRef = useRef<ScreenId>("welcome");

    const { template, allPackages, packageSets, eventTypes, maxVideographers, maxCamerasPerOp, welcomeSettings, loading, error: dataError } = useWizardStudioData();
    const { builderPackageId, priceEstimate, priceLoading, saveBuilderPackage, resolveBuilderPackageId } = useBuilderPackage(currentScreenId, eventTypes);

    const brandName = currentBrand?.display_name || currentBrand?.name || "";
    const brandInitial = brandName.charAt(0).toUpperCase();
    const currency = currentBrand?.currency ?? DEFAULT_CURRENCY;

    const { eventType, eventConfig, selectedEventTypeId, eventTypeOptions, filteredPackages, slotLabels, budgetLabels, budgetMax } =
        useWizardComputed({ responses, packageSets, allPackages, eventTypes, currency, brandId: currentBrand?.id ?? null, setResponses });

    const screens = useMemo(() => computeScreens(responses, eventConfig), [responses, eventConfig]);
    const screenIdx = screens.indexOf(currentScreenId);
    const progress = screens.length > 1 ? ((screenIdx + 1) / screens.length) * 100 : 0;
    screensRef.current = screens;
    currentRef.current = currentScreenId;

    const handleChange = useCallback((key: string, value: unknown) => setResponses((p) => applyWizardAnswer(p, key, value)), []);
    const goNext = useCallback(() => {
        const s = screensRef.current; const idx = s.indexOf(currentRef.current);
        if (idx >= 0 && idx < s.length - 1) { setDirection("forward"); setCurrentScreenId(s[idx + 1]); }
    }, []);
    const goBack = useCallback(() => {
        const s = screensRef.current; const idx = s.indexOf(currentRef.current);
        if (idx > 0) { setDirection("back"); setCurrentScreenId(s[idx - 1]); }
    }, []);
    const goTo = useCallback((id: ScreenId) => { setDirection("back"); setCurrentScreenId(id); }, []);
    const autoAdvance = useCallback(() => { setTimeout(goNext, 900); }, [goNext]);
    const singleSelect = useCallback((key: string, value: string) => setResponses((p) => applyWizardAnswer(p, key, value)), []);
    const multiToggle = useCallback((key: string, value: string) => setResponses((p) => {
        const cur: string[] = Array.isArray(p[key]) ? p[key] : [];
        return { ...p, [key]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] };
    }), []);

    const fetchCallSlots = useCallback(async (date: string) => {
        if (!currentBrand?.id || !date) { setCallSlots([]); return; }
        setCallSlotsLoading(true);
        try {
            const { wizardStudioDataApi } = await import("../api");
            const res = await wizardStudioDataApi.getDiscoveryCallSlots(date);
            setCallSlots(res.slots || []);
            if (res.duration_minutes) setCallSlotsDuration(res.duration_minutes);
        } catch { setCallSlots([]); } finally { setCallSlotsLoading(false); }
    }, [currentBrand?.id]);

    const handleContinue = useCallback(() => {
        if (REQUIRED.has(currentScreenId)) {
            let valid = true;
            if (currentScreenId === "event_type" && !responses.event_type) valid = false;
            if (currentScreenId === "date" && responses.date_state !== "unknown" && responses.date_state !== "approximate" && !responses.wedding_date) valid = false;
            if (currentScreenId === "date" && responses.date_state === "approximate" && !responses.wedding_date_approx) valid = false;
            if (currentScreenId === "fork" && !responses.package_path) valid = false;
            if (currentScreenId === "contact" && !contactReady(responses)) valid = false;
            if (currentScreenId === "your_name" && !responses.contact_first_name) valid = false;
            if (currentScreenId === "venue" && !locationStepReady("ceremony", responses)) valid = false;
            if (currentScreenId === "reception_place" && !["yes", "no", "unsure"].includes(String(responses.reception_same_place || ""))) valid = false;
            if (currentScreenId === "reception_venue" && !locationStepReady("reception", responses)) valid = false;
            if (currentScreenId === "bespoke_brief" && !String(responses.bespoke_brief || "").trim()) valid = false;
            if (!valid) { setValidationShake(true); setTimeout(() => setValidationShake(false), 600); return; }
        }
        if (currentScreenId === "your_role" && responses.getting_married !== "yes" && responses.getting_married !== "no") {
            setValidationShake(true);
            setTimeout(() => setValidationShake(false), 600);
            return;
        }
        if (currentScreenId === "call_details" && !discoveryCallSelectionReady(responses, callSlots, callSlotsLoading)) {
            setValidationShake(true);
            setTimeout(() => setValidationShake(false), 600);
            return;
        }
        if (currentScreenId === "builder" && (responses.builder_step || 1) === 1) {
            if (!canAdvanceBuilderStep1(responses)) {
                setValidationShake(true);
                setTimeout(() => setValidationShake(false), 600);
                return;
            }
        }
        if (currentScreenId === "builder" && (responses.builder_step || 1) < 3) {
            handleChange("builder_step", (responses.builder_step || 1) + 1); return;
        }
        if (currentScreenId === "builder" && currentBrand?.id && !builderPackageId) {
            saveBuilderPackage(responses);
        }
        goNext();
    }, [currentScreenId, responses, callSlots, callSlotsLoading, goNext, handleChange, currentBrand, builderPackageId, saveBuilderPackage]);

    const handleSubmit = async () => {
        if (!template || !contactReady(responses)) { goTo("contact"); return; }
        try {
            setSubmitting(true); setError(null);
            const offer = buildPackageSubmission({
                responses,
                offered: filteredPackages.map((pkg) => ({
                    id: pkg.id,
                    name: pkg.name,
                    price: offerPrice((pkg as { _totalCost?: number })._totalCost),
                })),
                formatPrice: (amount) => formatCurrency(amount, currency),
            });
            const selectedPkgId = offer.selectedPackageId;
            const scheduleId = responses.payment_schedule_template_id ? Number(responses.payment_schedule_template_id) : undefined;
            const payload: InquiryWizardSubmissionPayload = {
                template_id: template.id,
                responses: offer.responses,
                selected_package_id: selectedPkgId,
                contact: { first_name: String(responses.contact_first_name).trim(), last_name: String(responses.contact_last_name || "").trim() || undefined, email: String(responses.contact_email).trim(), phone_number: contactPhone(responses.contact_phone) },
                inquiry: { wedding_date: responses.date_state === "approximate" || responses.date_state === "unknown" ? undefined : responses.wedding_date, guest_count: inquiryGuestCount(responses), notes: offer.notes, lead_source: responses.lead_source, lead_source_details: responses.lead_source_details, selected_package_id: selectedPkgId, preferred_payment_schedule_template_id: scheduleId, event_type_id: selectedEventTypeId ?? undefined },
                preferred_payment_schedule_template_id: scheduleId,
            };
            if (linkedInquiryId) payload.inquiry_id = linkedInquiryId; else payload.create_inquiry = createInquiry;
            if (chosenAccountId) payload.client_id = chosenAccountId;
            if (responses.package_path === "build" && currentBrand?.id) {
                const pkgId = await resolveBuilderPackageId(responses);
                if (pkgId) { payload.selected_package_id = pkgId; if (payload.inquiry) payload.inquiry.selected_package_id = pkgId; payload.responses.selected_package = String(pkgId); }
            }
            await inquiryWizardSubmissionsApi.create(payload);
            setSubmitted(true);
            setTimeout(() => { window.location.href = linkedInquiryId ? `/inquiries/${linkedInquiryId}` : "/inquiries"; }, 2800);
        } catch (error) {
            const failure = submitFailureMessage(error);
            setError(failure.message);
            setAccountChoices(failure.accounts);
            if (failure.slotTaken) goTo("call_details");
        } finally { setSubmitting(false); }
    };

    const ctx = {
        responses, handleChange, singleSelect, multiToggle, autoAdvance, handleContinue, goNext, goTo,
        eventType, eventConfig, eventTypeOptions, filteredPackages, slotLabels, budgetLabels, budgetMax,
        currency, currentBrand, brandName, brandInitial, linkedInquiryId, template,
        createInquiry, setCreateInquiry, showCreateInquiryToggle: true, eventTypes, maxVideographers, maxCamerasPerOp,
        priceEstimate, priceLoading, welcomeSettings, callSlots, callSlotsLoading, callSlotsDuration, fetchCallSlots,
        allowPastDates: true,
    };

    const isOptional = !REQUIRED.has(currentScreenId) && currentScreenId !== "welcome" && currentScreenId !== "summary" && currentScreenId !== "call_details";

    const renderScreen = () => {
        switch (currentScreenId) {
            case "welcome": return <WelcomeScreen ctx={ctx} />;
            case "event_type": return <EventTypeScreen ctx={ctx} />;
            case "date": return <DateScreen ctx={ctx} />;
            case "guests": return <GuestsScreen ctx={ctx} />;
            case "your_name": return <YourNameScreen ctx={ctx} />;
            case "your_role": return <YourRoleScreen ctx={ctx} />;
            case "partner_role": return <PartnerRoleScreen ctx={ctx} />;
            case "partner": return <PartnerScreen ctx={ctx} />;
            case "bride_groom_names": return <BrideGroomNamesScreen ctx={ctx} />;
            case "birthday_contact": return <BirthdayContactScreen ctx={ctx} />;
            case "venue": return <VenueScreen ctx={ctx} />;
            case "reception_place": return <ReceptionPlaceScreen ctx={ctx} />;
            case "reception_venue": return <VenueScreen ctx={ctx} place="reception" />;
            case "fork": return <ForkScreen ctx={ctx} />;
            case "budget": return <BudgetScreen ctx={ctx} />;
            case "packages": return <PackagesScreen ctx={ctx} />;
            case "bespoke_brief": return <BespokeBriefScreen ctx={ctx} />;
            case "builder": return <BuilderScreen ctx={ctx} />;
            case "payment_terms": return <PaymentTermsScreen ctx={ctx} />;
            case "special": return <SpecialScreen ctx={ctx} />;
            case "source": return <SourceScreen ctx={ctx} />;
            case "call_offer": return <CallOfferScreen ctx={ctx} />;
            case "call_details": return <CallDetailsScreen ctx={ctx} />;
            case "contact": return <ContactScreen ctx={ctx} />;
            case "summary": return <SummaryScreen ctx={ctx} />;
            default: return null;
        }
    };

    const skeletonBg = "linear-gradient(90deg, #27272a 25%, #3f3f46 50%, #27272a 75%)";
    if (!currentBrand) return (
        <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", bgcolor: C.bg, gap: 3 }}>
            {[180, 120, 240].map((w, i) => <Box key={i} sx={{ width: w, height: 10, borderRadius: 5, background: skeletonBg, backgroundSize: "200% 100%", animation: `${shimmer} 1.6s ease-in-out ${i * 0.15}s infinite` }} />)}
            <Typography sx={{ color: C.muted, fontSize: "0.85rem" }}>Loading brand context...</Typography>
        </Box>
    );
    if (loading || dataError) return (
        <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", bgcolor: C.bg, gap: 3 }}>
            {dataError
                ? <Box sx={{ p: 5, maxWidth: 500, textAlign: "center", bgcolor: "hsl(240,4%,16%)", border: `1px solid hsl(240,4%,22%)`, borderRadius: 3, animation: `${scaleIn} 0.5s ease both` }}>
                    <Typography variant="h6" sx={{ color: C.text, mb: 1, fontWeight: 600 }}>Unable to load</Typography>
                    <Typography variant="body2" sx={{ color: C.muted, mb: 3 }}>{dataError}</Typography>
                </Box>
                : [180, 120, 240].map((w, i) => <Box key={i} sx={{ width: w, height: 10, borderRadius: 5, background: skeletonBg, backgroundSize: "200% 100%", animation: `${shimmer} 1.6s ease-in-out ${i * 0.15}s infinite` }} />)}
        </Box>
    );
    if (!template) return (
        <Box sx={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", bgcolor: C.bg }}>
            <Box sx={{ p: 5, maxWidth: 420, textAlign: "center", bgcolor: "hsl(240,4%,16%)", border: `1px solid hsl(240,4%,22%)`, borderRadius: 3, animation: `${scaleIn} 0.5s ease both` }}>
                <Typography variant="h6" sx={{ color: C.text, mb: 1, fontWeight: 600 }}>No questionnaire available</Typography>
                <Typography variant="body2" sx={{ color: C.muted }}>{"There's no active questionnaire at the moment."}</Typography>
            </Box>
        </Box>
    );
    if (submitted) return (
        <Box sx={{ minHeight: "100vh", bgcolor: C.bg, color: C.text, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Box sx={{ textAlign: "center", maxWidth: 500, p: 4, animation: `${scaleIn} 0.6s ease both` }}>
                <Box sx={{ width: 80, height: 80, borderRadius: "50%", background: `linear-gradient(135deg, ${alpha(C.success, 0.15)}, ${alpha(C.success, 0.05)})`, border: `2px solid ${alpha(C.success, 0.3)}`, display: "flex", alignItems: "center", justifyContent: "center", mx: "auto", mb: 4, animation: `${subtleFloat} 4s ease-in-out infinite` }}>
                    <CheckCircleIcon sx={{ color: C.success, fontSize: 40 }} />
                </Box>
                <Typography sx={{ fontSize: "1.75rem", fontWeight: 200, letterSpacing: "-0.02em", mb: 1.5 }}>All done!</Typography>
                <Typography sx={{ color: C.muted, fontSize: "0.95rem", lineHeight: 1.7 }}>{"Your questionnaire has been submitted. We'll be in touch soon."}</Typography>
                <CircularProgress size={18} thickness={3} sx={{ color: C.muted, mt: 3 }} />
                <Typography sx={{ color: alpha(C.muted, 0.5), fontSize: "0.72rem", mt: 1.5 }}>Redirecting&hellip;</Typography>
            </Box>
        </Box>
    );

    return (
        <WizardLayout
            currentScreenId={currentScreenId} screenIdx={screenIdx} progress={progress} direction={direction}
            validationShake={validationShake} error={error} onClearError={() => setError(null)}
            submitting={submitting} goBack={goBack} handleContinue={handleContinue} handleSubmit={handleSubmit}
            goNext={goNext} responses={responses} handleChange={handleChange} isOptional={isOptional}
            currentBrand={currentBrand} brandName={brandName} brandInitial={brandInitial}
            renderScreen={renderScreen}
            belowError={accountChoices.length > 0 ? (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 2 }}>
                    {accountChoices.map((account) => (
                        <Button
                            key={account.id}
                            onClick={() => { setChosenAccountId(account.id); setError(null); }}
                            sx={{
                                justifyContent: "flex-start", textTransform: "none", borderRadius: 2,
                                color: chosenAccountId === account.id ? C.text : C.muted,
                                border: `1px solid ${chosenAccountId === account.id ? C.accent : alpha(C.border, 0.8)}`,
                            }}
                        >
                            {account.displayName || `Account ${account.id}`}
                        </Button>
                    ))}
                </Box>
            ) : null}
        />
    );
}
