'use client';

import React from 'react';
import { Box, Typography, SxProps, Theme } from '@mui/material';
import PeopleIcon from '@mui/icons-material/People';
import VideocamIcon from '@mui/icons-material/Videocam';
import AssignmentIcon from '@mui/icons-material/Assignment';
import MovieIcon from '@mui/icons-material/Movie';

import { formatCurrency } from '@/shared/utils/formatUtils';
import type { TaskAutoGenerationPreview } from '@/features/catalog/task-library/types';
import type { ServicePackage } from '@/features/catalog/packages/types/service-package.types';

import type { PackageCrewSlotRecord, EquipmentRecord } from '../../../types';
import { computeOfferPrice } from '../../../utils/selectors';

// ─── Props ──────────────────────────────────────────────────────────
export interface SummaryCardProps {
    PackageCrewSlots: PackageCrewSlotRecord[];
    taskPreview: TaskAutoGenerationPreview | null;
    contents: Partial<ServicePackage>['contents'];
    allEquipment: EquipmentRecord[];
    currency: string;
    taxRate?: number;
    deliverablesCost?: number;
    cardSx: SxProps<Theme>;
}

function PriceBit({ icon, label, amount, currency }: { icon: React.ReactNode; label: string; amount: number; currency: string }) {
    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.25 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                {icon}
                <Typography sx={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                    {label}
                </Typography>
            </Box>
            <Typography sx={{ fontSize: '0.85rem', color: amount > 0 ? '#e2e8f0' : '#475569', fontWeight: 700, fontFamily: 'monospace' }}>
                {formatCurrency(amount, currency)}
            </Typography>
        </Box>
    );
}

// ─── Component ──────────────────────────────────────────────────────
export function SummaryCard({
    PackageCrewSlots,
    taskPreview,
    currency,
    taxRate,
    deliverablesCost = 0,
}: SummaryCardProps) {
    const price = computeOfferPrice(PackageCrewSlots, taskPreview, deliverablesCost, taxRate ?? 0);
    const totalCrewCost = price.crewCost;
    const crewMissingRate = PackageCrewSlots.some((slot) => {
        if (!slot.crew_id || !slot.job_role_id || Number(slot.hours) <= 0) return false;
        const match = slot.crew?.job_role_assignments?.find((row) => (row.job_role_id ?? row.job_role?.id) === slot.job_role_id);
        return !match?.payment_bracket;
    });
    const totalEquipCost = price.equipmentCost;
    const taskCost = price.taskCost;
    const subtotal = price.subtotal;
    const tax = price.tax;

    return (
        <Box sx={{
            display: 'flex', alignItems: 'center', gap: 2.5,
            px: 0, py: 0,
        }}>
                {/* Crew cost */}
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.25 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <PeopleIcon sx={{ fontSize: 13, color: '#EC4899' }} />
                        <Typography sx={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                            Crew
                        </Typography>
                    </Box>
                    <Typography sx={{ fontSize: '0.85rem', color: crewMissingRate ? '#f87171' : totalCrewCost > 0 ? '#e2e8f0' : '#475569', fontWeight: 700, fontFamily: 'monospace' }}>
                        {crewMissingRate ? 'Missing rate' : formatCurrency(totalCrewCost, currency)}
                    </Typography>
                </Box>

                <Typography sx={{ color: '#334155', fontSize: '1rem', fontWeight: 300 }}>+</Typography>

                {/* Equipment cost */}
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.25 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <VideocamIcon sx={{ fontSize: 13, color: '#10b981' }} />
                        <Typography sx={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                            Equipment
                        </Typography>
                    </Box>
                    <Typography sx={{ fontSize: '0.85rem', color: totalEquipCost > 0 ? '#e2e8f0' : '#475569', fontWeight: 700, fontFamily: 'monospace' }}>
                        {formatCurrency(totalEquipCost, currency)}
                    </Typography>
                </Box>

                <Typography sx={{ color: '#334155', fontSize: '1rem', fontWeight: 300 }}>+</Typography>

                <PriceBit icon={<AssignmentIcon sx={{ fontSize: 13, color: '#60a5fa' }} />} label="Tasks" amount={taskCost} currency={currency} />

                {deliverablesCost > 0 && (
                    <>
                        <Typography sx={{ color: '#334155', fontSize: '1rem', fontWeight: 300 }}>+</Typography>
                        <PriceBit icon={<MovieIcon sx={{ fontSize: 13, color: '#a78bfa' }} />} label="Deliverables" amount={deliverablesCost} currency={currency} />
                    </>
                )}

                <Typography sx={{ color: '#334155', fontSize: '1rem', fontWeight: 300 }}>=</Typography>

                <Box sx={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.25,
                    pl: 1.5, borderLeft: '1px solid rgba(245, 158, 11, 0.2)',
                }}>
                    <Typography sx={{ fontSize: '0.6rem', color: '#f59e0b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        Pre-tax
                    </Typography>
                    <Typography sx={{
                        fontSize: '1.2rem',
                        color: subtotal > 0 ? '#f59e0b' : '#475569',
                        fontWeight: 800,
                        fontFamily: 'monospace',
                        fontVariantNumeric: 'tabular-nums',
                    }}>
                        {subtotal > 0 ? formatCurrency(subtotal, currency) : '—'}
                    </Typography>
                    {tax.rate > 0 && (
                        <Typography sx={{ fontSize: '0.6rem', color: '#64748b' }}>
                            Tax {tax.rate}% on the invoice
                        </Typography>
                    )}
                </Box>
        </Box>
    );
}
