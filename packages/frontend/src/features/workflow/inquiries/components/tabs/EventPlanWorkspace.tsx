'use client';

import React, { useState } from 'react';
import { Alert, Box, Button, Stack } from '@mui/material';
import { AvailabilityCard, InquirySubjectsCard } from '..';
import { WorkflowCard } from '@/shared/ui/WorkflowCard';
import ScheduleTab from './ScheduleTab';
import EventPlanSurface from '@/features/workflow/scheduling/components/event-plan/EventPlanSurface';
import { InquiryColumn } from '../event-details-card/InquiryColumn';
import type { InquiryTabWithContextProps } from './types';

interface EventPlanWorkspaceProps extends InquiryTabWithContextProps {
    dateIsExact: boolean;
    dateLabel: string;
    packageId?: number | null;
}

/**
 * Inquiry-owned Event Plan shell.
 * The schedule workspace is the production plan. Costing and the older schedule tools stay collapsed.
 */
export default function EventPlanWorkspace({
    inquiry,
    onRefresh,
    inquiryTasks,
    currentPhase,
    phaseColor,
    onTasksChanged,
    dateIsExact,
    dateLabel,
    packageId,
    submission,
}: EventPlanWorkspaceProps) {
    const [editorOpen, setEditorOpen] = useState(false);
    const [peopleOpen, setPeopleOpen] = useState(false);
    const [availabilityOpen, setAvailabilityOpen] = useState(false);
    const guestCount = (submission?.responses as { guest_count?: unknown; guest_count_state?: unknown } | undefined);
    const guests = guestCount?.guest_count_state === 'unknown'
        ? "We're not sure yet"
        : (typeof guestCount?.guest_count === 'string' || typeof guestCount?.guest_count === 'number'
            ? guestCount.guest_count
            : null);
    const dateStatus = dateIsExact ? 'confirmed' as const : dateLabel === 'approximate' ? 'provisional' as const : 'unknown' as const;
    const confirmedDate = dateIsExact && inquiry.event_date
        ? new Date(inquiry.event_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
        : null;

    return (
        <Stack spacing={2.5}>
            {inquiry.project_id && (
                <Alert severity="info" action={
                    <Button href={`/projects/${inquiry.project_id}`} size="small" sx={{ textTransform: 'none' }}>
                        Open project
                    </Button>
                }>
                    This inquiry is booked. Production planning now lives on the project. The inquiry keeps the customer and the commercial record.
                </Alert>
            )}

            {packageId && !inquiry.project_id && (
                <EventPlanSurface
                    owner={{ type: 'inquiry', id: inquiry.id }}
                    packageId={packageId}
                    dateStatus={dateStatus}
                    dateDetail={dateStatus === 'provisional' ? 'The approximate date' : confirmedDate}
                    locationExtra={(
                        <Box id="venues-section" sx={{ mb: 1.5 }}>
                            <InquiryColumn inquiryId={inquiry.id} showSnapshot={false} showPriorities={false} venueEditing />
                        </Box>
                    )}
                    onOpenTools={() => setEditorOpen((open) => !open)}
                    toolsLabel={editorOpen ? 'Hide internal costs and schedule tools' : 'Internal costs and schedule tools'}
                />
            )}

            {!packageId && !inquiry.project_id && (
                <Box sx={{ px: 2.5, py: 3, borderRadius: 2, border: '1px dashed rgba(148,163,184,0.24)', color: '#cbd5e1' }}>
                    Choose a package in Booking to build the event plan.
                </Box>
            )}

            {packageId && !inquiry.project_id && (
                <Box id="schedule-section">
                    {editorOpen && (
                        <Box sx={{ mt: 1.5 }}>
                            <ScheduleTab
                                inquiryId={inquiry.id}
                                projectId={inquiry.project_id}
                                sourcePackageId={packageId}
                            />
                        </Box>
                    )}
                </Box>
            )}

            {packageId && !inquiry.project_id && (
                <Box>
                    <Button size="small" onClick={() => setPeopleOpen((open) => !open)} sx={{ textTransform: 'none' }}>
                        {peopleOpen ? 'Hide people' : 'People named on this inquiry'}
                    </Button>
                    {peopleOpen && (
                        <Box id="subjects-section" sx={{ mt: 1 }}>
                            <InquirySubjectsCard inquiryId={inquiry.id} guestCount={guests} />
                        </Box>
                    )}
                </Box>
            )}

            {packageId && dateIsExact && !inquiry.project_id && (
                <Box>
                    <Button size="small" onClick={() => setAvailabilityOpen((open) => !open)} sx={{ textTransform: 'none' }}>
                        {availabilityOpen ? 'Hide availability' : 'Crew and equipment availability'}
                    </Button>
                    {availabilityOpen && (
                        <Box id="availability-section" sx={{ mt: 1 }}>
                            <AvailabilityCard
                                inquiry={inquiry}
                                inquiryTasks={inquiryTasks}
                                isActive={currentPhase === 'inquiry-wizard'}
                                activeColor={phaseColor('inquiry-wizard')}
                                onTasksChanged={onTasksChanged}
                                WorkflowCard={WorkflowCard}
                            />
                        </Box>
                    )}
                </Box>
            )}

        </Stack>
    );
}
