import type { Inquiry, InquiryTask } from '@/features/workflow/inquiries/types';
import type { InquiryWizardSubmission } from '@/features/workflow/inquiry-wizard';
import type { ConversionData } from '../../lib';
import type { BookingStage, CommercialHeadline } from '../../lib/inquiry-workspace';

/* ------------------------------------------------------------------ */
/*  Props                                                              */
/* ------------------------------------------------------------------ */
export interface CommandCenterHeaderProps {
    inquiry: Inquiry & { activity_logs?: unknown[] };
    inquiryTasks: InquiryTask[];
    inquiryWizardSubmission: InquiryWizardSubmission | null;
    conversionData: ConversionData;
    daysInPipeline: number;
    headline: CommercialHeadline;
    stage: BookingStage;
    onRefresh: () => Promise<void>;
    onSnackbar: (msg: string) => void;
}

export interface ContactInfoProps {
    inquiry: Inquiry & { activity_logs?: unknown[] };
    conversionData: ConversionData;
    onRefresh: () => Promise<void>;
    onSnackbar: (msg: string) => void;
}

export interface MetricsPillsProps {
    inquiry: Inquiry;
    inquiryWizardSubmission: InquiryWizardSubmission | null;
    headline: CommercialHeadline;
    stage: BookingStage;
    validityDays: number;
}

export interface HeaderActionsProps {
    inquiry: Inquiry;
    inquiryTasks: InquiryTask[];
    submission: InquiryWizardSubmission | null;
    onRefresh: () => Promise<void>;
    onSnackbar: (msg: string) => void;
    /** Phone header: one primary button only (Open project / Convert / Mark Qualified). */
    mobilePrimaryOnly?: boolean;
}
