import React from 'react';
import { Box, Typography, Chip } from '@mui/material';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import type { LiveCoverageIssue } from '@/features/workflow/locations/utils/camera-framing';

interface ConflictListPanelProps {
    issues: LiveCoverageIssue[];
}

/**
 * Live coverage issues from the floor-plan canvas: cameras that cannot
 * see their editorial targets, or are not aimed at them.
 */
export const ConflictListPanel: React.FC<ConflictListPanelProps> = ({
    issues,
}) => {
    if (issues.length === 0) return null;

    return (
        <Box
            sx={{
                mx: 0.5,
                mt: 0.5,
                px: 1,
                py: 0.75,
                bgcolor: 'rgba(244,196,48,0.06)',
                border: '1px solid rgba(244,196,48,0.2)',
                borderRadius: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 0.5,
            }}
        >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <WarningAmberRoundedIcon sx={{ fontSize: 13, color: 'rgba(244,196,48,0.7)' }} />
                <Typography
                    sx={{
                        fontSize: '0.6rem',
                        color: 'rgba(244,196,48,0.85)',
                        fontWeight: 600,
                        letterSpacing: '0.02em',
                        textTransform: 'uppercase',
                    }}
                >
                    Coverage ({issues.length})
                </Typography>
            </Box>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                {issues.map((issue) => (
                    <Box
                        key={`cam-${issue.cameraNumber}`}
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 0.5,
                            fontSize: '0.65rem',
                            color: 'rgba(255,255,255,0.7)',
                        }}
                    >
                        <Chip
                            size="small"
                            label={`Cam ${issue.cameraNumber}`}
                            sx={{
                                height: 16,
                                fontSize: '0.55rem',
                                bgcolor: 'rgba(255,255,255,0.08)',
                                color: 'rgba(255,255,255,0.7)',
                                '& .MuiChip-label': { px: 0.75 },
                            }}
                        />
                        <Typography sx={{ fontSize: '0.65rem' }}>
                            {issue.missedSubjectIds.length > 0 ? (
                                <>
                                    cannot see{' '}
                                    <Box component="span" sx={{ color: 'rgba(244,196,48,0.9)' }}>
                                        {issue.missedNames.join(', ')}
                                    </Box>
                                </>
                            ) : (
                                'not aimed at targets'
                            )}
                        </Typography>
                    </Box>
                ))}
            </Box>
        </Box>
    );
};
