'use client';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { Box, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { CheckCircle as CheckCircleIcon } from '@mui/icons-material';
import { DEFAULT_CURRENCY, formatCurrency } from '@projectflo/shared';
import { buildPackageSubmission, applyWizardAnswer, offerPrice } from '../selectors/package-offer';
import { contactPhone, contactReady } from '../selectors/contact-answers';
import { C, REQUIRED } from '../constants/wizard-config';
import { discoveryCallSelectionReady, submitFailureMessage } from '../selectors/discovery-call-selection';
import { shimmer, scaleIn, subtleFloat } from '../constants/animations';
import { computePublicScreens } from '../selectors/wizard-navigation';
import { inquiryGuestCount } from '../selectors/guest-answers';
import { locationStepReady } from '../selectors/location-answers';
import type { AnyRecord, ScreenId, Direction, InquiryWizardSubmissionPayload } from '../types';
import { publicInquiryWizardApi } from '../api';
import { usePublicWizardData } from '../hooks/usePublicWizardData';
import { useWizardComputed } from '../hooks/useWizardComputed';
import { useBuilderPackage } from '../hooks/useBuilderPackage';
import { canAdvanceBuilderStep1 } from '../utils/builder-blueprint-responses';
import {
    WizardLayout, WelcomeScreen, EventTypeScreen, DateScreen, GuestsScreen,
    YourNameScreen, YourRoleScreen, PartnerRoleScreen,
    PartnerScreen, BrideGroomNamesScreen, BirthdayContactScreen,
    VenueScreen, ReceptionPlaceScreen, ForkScreen, BudgetScreen,
    PackagesScreen, BespokeBriefScreen, BuilderScreen, PaymentTermsScreen, SpecialScreen, SourceScreen,
    CallOfferScreen, CallDetailsScreen, ContactScreen, SummaryScreen,
} from '../components';
import type { Brand } from '@/features/platform/brand/types';

export default function PublicInquiryWizardScreen() {
    const params = useParams();
    const token = params?.token as string;

    const [currentScreenId, setCurrentScreenId] = useState<ScreenId>('welcome');
    const [direction, setDirection] = useState<Direction>('forward');
    const [responses, setResponses] = useState<AnyRecord>({});
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [validationShake, setValidationShake] = useState(false);
    const [callSlots, setCallSlots] = useState<{ time: string; available: boolean }[]>([]);
    const [callSlotsLoading, setCallSlotsLoading] = useState(false);
    const [callSlotsDuration, setCallSlotsDuration] = useState(20);
    const screensRef = useRef<ScreenId[]>([]);
    const currentRef = useRef<ScreenId>('welcome');

    const { template, allPackages, packageSets, eventTypes, maxVideographers, maxCamerasPerOp, welcomeSettings, brand, paymentSchedules, brandName, brandInitial, currencyCode, horizonMonths, loading, error: dataError } = usePublicWizardData(token);
    const { builderPackageId, priceEstimate, priceLoading } = useBuilderPackage(currentScreenId, eventTypes);

    const currency = brand?.currency ?? DEFAULT_CURRENCY;

    const { eventType, eventConfig, selectedEventTypeId, eventTypeOptions, filteredPackages, slotLabels, budgetLabels, budgetMax } =
        useWizardComputed({ responses, packageSets, allPackages, eventTypes, currency, brandId: brand?.id ?? null, setResponses });

    const screens = useMemo(() => computePublicScreens(responses, eventConfig), [responses, eventConfig]);
    const screenIdx = screens.indexOf(currentScreenId);
    const progress = screens.length > 1 ? ((screenIdx + 1) / screens.length) * 100 : 0;
    screensRef.current = screens;
    currentRef.current = currentScreenId;

    const handleChange = useCallback((key: string, value: unknown) => setResponses((p) => applyWizardAnswer(p, key, value)), []);

    const goNext = useCallback(() => {
        const s = screensRef.current; const idx = s.indexOf(currentRef.current);
        if (idx >= 0 && idx < s.length - 1) { setDirection('forward'); setCurrentScreenId(s[idx + 1]); }
    }, []);
    const goBack = useCallback(() => {
        const s = screensRef.current; const idx = s.indexOf(currentRef.current);
        if (idx > 0) { setDirection('back'); setCurrentScreenId(s[idx - 1]); }
    }, []);
    const goTo = useCallback((id: ScreenId) => { setDirection('back'); setCurrentScreenId(id); }, []);
    const autoAdvance = useCallback(() => { setTimeout(goNext, 900); }, [goNext]);
    const singleSelect = useCallback((key: string, value: string) => setResponses((p) => applyWizardAnswer(p, key, value)), []);
    const multiToggle = useCallback((key: string, value: string) => setResponses((p) => {
        const cur: string[] = Array.isArray(p[key]) ? p[key] as string[] : [];
        return { ...p, [key]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] };
    }), []);

    const fetchCallSlots = useCallback(async (date: string) => {
        if (!token || !date) {
            setCallSlots([]);
            return;
        }
        setCallSlotsLoading(true);
        try {
            const res = await publicInquiryWizardApi.getDiscoveryCallSlots(token, date);
            setCallSlots(res.slots || []);
            if (res.duration_minutes) setCallSlotsDuration(res.duration_minutes);
        } catch {
            setCallSlots([]);
        } finally {
            setCallSlotsLoading(false);
        }
    }, [token]);

    const handleContinue = useCallback(() => {
        if (REQUIRED.has(currentScreenId)) {
            let valid = true;
            if (currentScreenId === 'event_type' && !responses.event_type) valid = false;
            if (currentScreenId === 'date' && responses.date_state !== 'unknown' && responses.date_state !== 'approximate' && !responses.wedding_date) valid = false;
            if (currentScreenId === 'date' && responses.date_state === 'approximate' && !responses.wedding_date_approx) valid = false;
            if (currentScreenId === 'fork' && !responses.package_path) valid = false;
            if (currentScreenId === 'contact' && !contactReady(responses)) valid = false;
            if (currentScreenId === 'your_name' && !responses.contact_first_name) valid = false;
            if (currentScreenId === 'venue' && !locationStepReady('ceremony', responses)) valid = false;
            if (currentScreenId === 'reception_place' && !['yes', 'no', 'unsure'].includes(String(responses.reception_same_place || ''))) valid = false;
            if (currentScreenId === 'reception_venue' && !locationStepReady('reception', responses)) valid = false;
            if (currentScreenId === 'bespoke_brief' && !String(responses.bespoke_brief || '').trim()) valid = false;
            if (!valid) { setValidationShake(true); setTimeout(() => setValidationShake(false), 600); return; }
        }
        if (currentScreenId === 'your_role' && responses.getting_married !== 'yes' && responses.getting_married !== 'no') {
            setValidationShake(true);
            setTimeout(() => setValidationShake(false), 600);
            return;
        }
        if (currentScreenId === 'call_details' && !discoveryCallSelectionReady(responses, callSlots, callSlotsLoading)) {
            setValidationShake(true);
            setTimeout(() => setValidationShake(false), 600);
            return;
        }
        if (currentScreenId === 'builder' && (responses.builder_step || 1) === 1) {
            if (!canAdvanceBuilderStep1(responses)) {
                setValidationShake(true);
                setTimeout(() => setValidationShake(false), 600);
                return;
            }
        }
        if (currentScreenId === 'builder' && (responses.builder_step || 1) < 3) {
            handleChange('builder_step', (responses.builder_step || 1) + 1); return;
        }
        goNext();
    }, [currentScreenId, responses, callSlots, callSlotsLoading, goNext, handleChange]);

    const handleSubmit = async () => {
        if (!template || !contactReady(responses)) { goTo('contact'); return; }
        try {
            setSubmitting(true); setError(null);
            const offer = buildPackageSubmission({
                responses,
                offered: filteredPackages.map((pkg) => ({
                    id: pkg.id,
                    name: pkg.name,
                    price: offerPrice((pkg as { _totalCost?: number })._totalCost),
                })),
                formatPrice: (amount) => formatCurrency(amount, currencyCode),
            });
            const selectedPkgId = offer.selectedPackageId;
            const scheduleRaw = responses.payment_schedule_template_id;
            const scheduleId = scheduleRaw != null && scheduleRaw !== '' && Number.isFinite(Number(scheduleRaw))
                ? Number(scheduleRaw)
                : undefined;
            const payload: InquiryWizardSubmissionPayload = {
                template_id: template.id,
                responses: offer.responses,
                selected_package_id: selectedPkgId,
                preferred_payment_schedule_template_id: scheduleId,
                contact: { first_name: String(responses.contact_first_name).trim(), last_name: String(responses.contact_last_name || '').trim() || undefined, email: String(responses.contact_email).trim(), phone_number: contactPhone(responses.contact_phone) },
                create_inquiry: true,
                inquiry: { wedding_date: responses.date_state === 'approximate' || responses.date_state === 'unknown' ? undefined : responses.wedding_date as string | undefined, guest_count: inquiryGuestCount(responses), notes: offer.notes, lead_source: responses.lead_source as string | undefined, lead_source_details: responses.lead_source_details as string | undefined, selected_package_id: selectedPkgId, preferred_payment_schedule_template_id: scheduleId, event_type_id: selectedEventTypeId ?? undefined },
            };
            if (responses.package_path === 'build' && builderPackageId) {
                payload.selected_package_id = builderPackageId;
                if (payload.inquiry) payload.inquiry.selected_package_id = builderPackageId;
                payload.responses.selected_package = String(builderPackageId);
            }
            await publicInquiryWizardApi.submit(token, payload as unknown as Record<string, unknown>);
            setSubmitted(true);
        } catch (error) {
            const failure = submitFailureMessage(error);
            setError(failure.message);
            if (failure.slotTaken) goTo('call_details');
        } finally { setSubmitting(false); }
    };

    const ctx = {
        responses, handleChange, singleSelect, multiToggle, autoAdvance, handleContinue, goNext, goTo,
        eventType, eventConfig, eventTypeOptions, filteredPackages, slotLabels, budgetLabels, budgetMax,
        currency: currencyCode, currentBrand: brand as unknown as Brand, brandName, brandInitial,
        linkedInquiryId: null, template,
        createInquiry: true, setCreateInquiry: () => undefined,
        eventTypes, maxVideographers, maxCamerasPerOp,
        priceEstimate, priceLoading, welcomeSettings,
        callSlots, callSlotsLoading, callSlotsDuration, fetchCallSlots,
        paymentSchedules,
        allowPastDates: false,
        horizonMonths,
        builderPresetsOnly: true,
    };

    const isOptional = !REQUIRED.has(currentScreenId) && currentScreenId !== 'welcome' && currentScreenId !== 'event_type' && currentScreenId !== 'summary' && currentScreenId !== 'call_details';

    const renderScreen = () => {
        switch (currentScreenId) {
            case 'welcome': return <WelcomeScreen ctx={ctx} />;
            case 'event_type': return <EventTypeScreen ctx={ctx} />;
            case 'date': return <DateScreen ctx={ctx} />;
            case 'guests': return <GuestsScreen ctx={ctx} />;
            case 'your_name': return <YourNameScreen ctx={ctx} />;
            case 'your_role': return <YourRoleScreen ctx={ctx} />;
            case 'partner_role': return <PartnerRoleScreen ctx={ctx} />;
            case 'partner': return <PartnerScreen ctx={ctx} />;
            case 'bride_groom_names': return <BrideGroomNamesScreen ctx={ctx} />;
            case 'birthday_contact': return <BirthdayContactScreen ctx={ctx} />;
            case 'venue': return <VenueScreen ctx={ctx} />;
            case 'reception_place': return <ReceptionPlaceScreen ctx={ctx} />;
            case 'reception_venue': return <VenueScreen ctx={ctx} place="reception" />;
            case 'fork': return <ForkScreen ctx={ctx} />;
            case 'budget': return <BudgetScreen ctx={ctx} />;
            case 'packages': return <PackagesScreen ctx={ctx} />;
            case 'bespoke_brief': return <BespokeBriefScreen ctx={ctx} />;
            case 'builder': return <BuilderScreen ctx={ctx} />;
            case 'payment_terms': return <PaymentTermsScreen ctx={ctx} />;
            case 'special': return <SpecialScreen ctx={ctx} />;
            case 'source': return <SourceScreen ctx={ctx} />;
            case 'call_offer': return <CallOfferScreen ctx={ctx} />;
            case 'call_details': return <CallDetailsScreen ctx={ctx} />;
            case 'contact': return <ContactScreen ctx={ctx} />;
            case 'summary': return <SummaryScreen ctx={ctx} />;
            default: return null;
        }
    };

    const skeletonBg = 'linear-gradient(90deg, #27272a 25%, #3f3f46 50%, #27272a 75%)';

    if (loading) return (
        <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', bgcolor: C.bg, gap: 3 }}>
            {[180, 120, 240].map((w, i) => <Box key={i} sx={{ width: w, height: 10, borderRadius: 5, background: skeletonBg, backgroundSize: '200% 100%', animation: `${shimmer} 1.6s ease-in-out ${i * 0.15}s infinite` }} />)}
        </Box>
    );

    if (dataError && !template) return (
        <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: C.bg, p: 3 }}>
            <Box sx={{ p: 5, maxWidth: 420, textAlign: 'center', bgcolor: 'hsl(240,4%,16%)', border: '1px solid hsl(240,4%,22%)', borderRadius: 3, animation: `${scaleIn} 0.5s ease both` }}>
                <Typography variant="h6" sx={{ color: C.text, mb: 1, fontWeight: 600 }}>Inquiry Wizard Not Found</Typography>
                <Typography variant="body2" sx={{ color: C.muted, lineHeight: 1.6 }}>{dataError}</Typography>
            </Box>
        </Box>
    );

    if (!template) return null;

    if (submitted) return (
        <Box sx={{ minHeight: '100vh', bgcolor: C.bg, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Box sx={{ textAlign: 'center', maxWidth: 500, p: 4, animation: `${scaleIn} 0.6s ease both` }}>
                <Box sx={{ width: 80, height: 80, borderRadius: '50%', background: `linear-gradient(135deg, ${alpha(C.success, 0.15)}, ${alpha(C.success, 0.05)})`, border: `2px solid ${alpha(C.success, 0.3)}`, display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: 4, animation: `${subtleFloat} 4s ease-in-out infinite` }}>
                    <CheckCircleIcon sx={{ color: C.success, fontSize: 40 }} />
                </Box>
                <Typography sx={{ fontSize: '1.75rem', fontWeight: 200, letterSpacing: '-0.02em', mb: 1.5 }}>All done!</Typography>
                <Typography sx={{ color: C.muted, fontSize: '0.95rem', lineHeight: 1.7 }}>
                    Your inquiry has been submitted. We&apos;ll be in touch soon.
                </Typography>
            </Box>
        </Box>
    );

    return (
        <WizardLayout
            currentScreenId={currentScreenId}
            screenIdx={screenIdx}
            progress={progress}
            direction={direction}
            validationShake={validationShake}
            error={error}
            onClearError={() => setError(null)}
            submitting={submitting}
            goBack={goBack}
            handleContinue={handleContinue}
            handleSubmit={handleSubmit}
            goNext={goNext}
            responses={responses}
            handleChange={handleChange}
            isOptional={isOptional}
            currentBrand={brand as unknown as Brand}
            brandName={brandName}
            brandInitial={brandInitial}
            renderScreen={renderScreen}
        />
    );
}
