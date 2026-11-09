'use client';

import React from 'react';
import { Box, Typography } from '@mui/material';
import type { LocationSpace } from '../types';

const INDOOR_LABEL: Record<NonNullable<LocationSpace['indoor_outdoor']>, string> = {
    INDOOR: 'Indoor',
    OUTDOOR: 'Outdoor',
    PARTIALLY_COVERED: 'Covered',
};

const LIGHT_LABEL: Record<NonNullable<LocationSpace['natural_light']>, string> = {
    ABUNDANT: 'Abundant light',
    MODERATE: 'Moderate light',
    LOW: 'Low light',
    NONE: 'No light',
};

interface LocationSpaceCardProps {
    space: LocationSpace;
    onClick: () => void;
}

export function LocationSpaceCard({ space, onClick }: LocationSpaceCardProps) {
    const meta = [space.space_type, space.capacity != null ? `${space.capacity}` : null]
        .filter(Boolean)
        .join(' · ');

    return (
        <Box
            component="button"
            type="button"
            onClick={onClick}
            sx={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                cursor: 'pointer',
                px: 1.25,
                py: 1,
                borderRadius: 1.5,
                bgcolor: 'rgba(16,185,129,0.04)',
                border: '1px solid rgba(16,185,129,0.12)',
                color: 'inherit',
                font: 'inherit',
                transition: 'border-color 0.15s ease, background-color 0.15s ease',
                '&:hover': {
                    bgcolor: 'rgba(16,185,129,0.08)',
                    borderColor: 'rgba(16,185,129,0.28)',
                },
                '&:focus-visible': {
                    outline: '2px solid #10b981',
                    outlineOffset: 2,
                },
            }}
        >
            <Typography sx={{ fontSize: '0.8rem', fontWeight: 650, color: 'rgba(255,255,255,0.88)', lineHeight: 1.25 }}>
                {space.name}
            </Typography>
            {meta ? (
                <Typography sx={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', mt: 0.2 }}>
                    {meta}
                </Typography>
            ) : null}
            {(space.indoor_outdoor || space.natural_light) ? (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.6 }}>
                    {space.indoor_outdoor ? (
                        <ChipLabel tone="emerald">{INDOOR_LABEL[space.indoor_outdoor]}</ChipLabel>
                    ) : null}
                    {space.natural_light ? (
                        <ChipLabel tone="amber">{LIGHT_LABEL[space.natural_light]}</ChipLabel>
                    ) : null}
                </Box>
            ) : null}
        </Box>
    );
}

function ChipLabel({ children, tone }: { children: React.ReactNode; tone: 'emerald' | 'amber' }) {
    const palette = tone === 'emerald'
        ? { bg: 'rgba(16,185,129,0.1)', color: 'rgba(110,231,183,0.9)', border: 'rgba(16,185,129,0.18)' }
        : { bg: 'rgba(250,204,21,0.08)', color: 'rgba(253,224,71,0.85)', border: 'rgba(250,204,21,0.16)' };

    return (
        <Typography
            component="span"
            sx={{
                fontSize: '0.58rem',
                fontWeight: 650,
                letterSpacing: '0.02em',
                px: 0.6,
                py: 0.15,
                borderRadius: 0.75,
                bgcolor: palette.bg,
                color: palette.color,
                border: `1px solid ${palette.border}`,
            }}
        >
            {children}
        </Typography>
    );
}
