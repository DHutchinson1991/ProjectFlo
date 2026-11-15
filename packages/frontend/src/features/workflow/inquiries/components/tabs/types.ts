import type { Inquiry, InquiryTask } from '@/features/workflow/inquiries/types';
import type { InquiryWizardSubmission } from '@/features/workflow/inquiry-wizard';

export type { InquiryTabId, CommercialStep } from '../../lib/inquiry-workspace';
export {
    parseInquiryTab,
    parseCommercialStep,
    navigateToSection,
    workspaceForSection,
    SECTION_TO_WORKSPACE,
} from '../../lib/inquiry-workspace';

/** Common props shared by all inquiry tab components. */
export interface InquiryTabProps {
    inquiry: Inquiry;
    onRefresh: () => Promise<void>;
}

/** Extended props for tabs that need extra data. */
export interface InquiryTabWithContextProps extends InquiryTabProps {
    inquiryTasks: InquiryTask[];
    submission: InquiryWizardSubmission | null;
    currentPhase: string;
    phaseColor: (id: string) => string | undefined;
    onTasksChanged: () => void;
    onScheduleClick: () => void;
}
