import { inquiriesApi } from "@/features/workflow/inquiries/api";
import { inquiryWizardSubmissionsApi } from "@/features/workflow/inquiry-wizard";

export const inquiryDetailKey = (inquiryId: number) => ["inquiries", "detail", inquiryId] as const;

export const INQUIRY_DETAIL_STALE_MS = 60 * 1000;

/** The inquiry and its intake submission load together, so the page does not wait twice. */
export async function fetchInquiryDetail(inquiryId: number) {
  const [inquiry, submission] = await Promise.all([
    inquiriesApi.getById(inquiryId),
    inquiryWizardSubmissionsApi.getSingleByInquiryId(inquiryId, "INTAKE").catch(() => null),
  ]);
  return { inquiry, submission: submission || null };
}
