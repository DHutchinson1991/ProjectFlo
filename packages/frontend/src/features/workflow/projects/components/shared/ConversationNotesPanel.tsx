'use client';

import React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { notesLookLabeled, parseLabeledNotes } from '../../utils/labeled-notes';

interface ConversationNotesPanelProps {
    notes: string;
    title?: string;
    dense?: boolean;
}

/** Renders studio conversation notes as labeled sections when the text uses `Label: value` lines. */
export function ConversationNotesPanel({
    notes,
    title = 'Conversation notes',
    dense = false,
}: ConversationNotesPanelProps) {
    const labeled = notesLookLabeled(notes);
    const sections = labeled ? parseLabeledNotes(notes) : [];

    return (
        <Box>
            {title ? (
                <Typography
                    sx={{
                        color: '#f1f5f9',
                        fontSize: dense ? '0.85rem' : '0.9rem',
                        fontWeight: 700,
                        mb: dense ? 1 : 1.5,
                    }}
                >
                    {title}
                </Typography>
            ) : null}
            {labeled ? (
                <Stack spacing={1.25}>
                    {sections.map((section, index) => (
                        <Box key={`${section.label || 'note'}-${index}`}>
                            {section.label ? (
                                <Typography
                                    sx={{
                                        color: '#64748b',
                                        fontSize: '0.72rem',
                                        fontWeight: 600,
                                        mb: 0.25,
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.04em',
                                    }}
                                >
                                    {section.label}
                                </Typography>
                            ) : null}
                            <Typography sx={{ color: '#cbd5e1', fontSize: '0.85rem', whiteSpace: 'pre-wrap' }}>
                                {section.value}
                            </Typography>
                        </Box>
                    ))}
                </Stack>
            ) : (
                <Typography sx={{ color: '#cbd5e1', fontSize: '0.85rem', whiteSpace: 'pre-wrap' }}>
                    {notes}
                </Typography>
            )}
        </Box>
    );
}
