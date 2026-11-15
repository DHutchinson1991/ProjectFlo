import type { Inquiry } from '@/features/workflow/inquiries/types';
import type { InquiryWizardSubmission } from '@/features/workflow/inquiry-wizard';

export interface EventDetailsCardProps {
    inquiry: Inquiry & { activity_logs?: unknown[] };
    onRefresh?: () => Promise<void>;
    isActive?: boolean;
    activeColor?: string;
    submission?: InquiryWizardSubmission | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    WorkflowCard: React.ComponentType<any>;
    /** Overview passes this so the map and photograph stay a preview. */
    onOpenVenues?: () => void;
}

export interface VenueSectionProps {
    venueShortName: string;
    venueLabel: string;
    structuredAddress: { label: string; value: string }[];
    distance: string | null;
    hasVenueCoords: boolean;
}

export interface EventNotesSectionProps {
    partnerName?: string;
    coupleNames?: string;
    discoverySummary?: string;
    specialRequests?: string;
    birthdayPerson?: string;
    birthdayRelation?: string;
    isBirthdayPerson?: string;
}

