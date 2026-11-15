'use client';

import React from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import ContentOverview from '@/features/content/films/components/ContentOverview';
import { inquiriesApi } from '../../api';
import type { InquiryFilmSummary } from '../../api';
import type { InquiryTabProps } from './types';

/**
 * Inquiry-owned view of films that already exist.
 * Editing stays in Content Builder. After booking, the project is the place that changes them.
 */
export default function ContentWorkspace({ inquiry }: InquiryTabProps) {
    const booked = Boolean(inquiry.project_id);
    const films = useQuery({
        queryKey: ['workflow', 'inquiries', inquiry.id, 'content-films', inquiry.project_id ?? null],
        queryFn: () => booked
            ? inquiriesApi.projectFilms(inquiry.project_id as number)
            : inquiriesApi.scheduleSnapshot.getFilms(inquiry.id) as Promise<InquiryFilmSummary[]>,
        enabled: Boolean(inquiry.selected_package_id || inquiry.project_id),
    });
    const rows = (films.data ?? []) as InquiryFilmSummary[];

    return (
        <Stack spacing={2.5}>
            <Box>
                <Typography sx={{ color: '#f8fafc', fontWeight: 700, fontSize: '1.05rem' }}>
                    Content
                </Typography>
                <Typography sx={{ color: '#94a3b8', fontSize: '0.85rem', mt: 0.5, maxWidth: 720 }}>
                    Films and deliverables for this inquiry. Scene edits, music and source moments stay in Content Builder.
                </Typography>
            </Box>

            {booked && (
                <Box sx={{
                    px: 2.5, py: 2, borderRadius: 3,
                    border: '1px solid rgba(59,130,246,0.28)',
                    bgcolor: 'rgba(59,130,246,0.08)',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2,
                }}>
                    <Box>
                        <Typography sx={{ color: '#f8fafc', fontWeight: 700 }}>Film work continues on the project</Typography>
                        <Typography sx={{ color: '#cbd5e1', fontSize: '0.85rem', mt: 0.5 }}>
                            This inquiry keeps the list. It does not keep a second editable copy.
                        </Typography>
                    </Box>
                    <Button href={`/projects/${inquiry.project_id}`} variant="contained" sx={{ textTransform: 'none', flexShrink: 0 }}>
                        Open project
                    </Button>
                </Box>
            )}

            {!inquiry.selected_package_id && !booked && (
                <Empty
                    title="No package yet"
                    detail="Choose a package in Booking. Its films appear here, and creative planning stays in Content."
                    action="Choose a package"
                    href="?tab=booking&step=package"
                />
            )}

            {inquiry.selected_package_id && films.isLoading && (
                <Typography sx={{ color: '#94a3b8', fontSize: '0.85rem' }}>Loading films…</Typography>
            )}

            {inquiry.selected_package_id && !films.isLoading && rows.length === 0 && (
                <Empty
                    title="No films on this inquiry"
                    detail="The selected package has not produced film records yet. Package scope still shows the priced deliverables."
                    action="Review the package"
                    href="?tab=booking&step=package"
                />
            )}

            {rows.length > 0 && (
                <ContentOverview films={rows} hrefFor={(film) => `/instance-films/${film.id}`} />
            )}
        </Stack>
    );
}

function Empty({ title, detail, action, href }: { title: string; detail: string; action: string; href: string }) {
    return (
        <Box sx={{
            px: 2.5, py: 3, borderRadius: 3,
            border: '1px dashed rgba(148,163,184,0.24)',
        }}>
            <Typography sx={{ color: '#f8fafc', fontWeight: 700 }}>{title}</Typography>
            <Typography sx={{ color: '#94a3b8', fontSize: '0.85rem', mt: 0.75, maxWidth: 560 }}>{detail}</Typography>
            <Button href={href} size="small" sx={{ textTransform: 'none', mt: 1.5 }}>{action}</Button>
        </Box>
    );
}
