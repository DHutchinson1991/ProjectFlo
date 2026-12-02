import { useQuery } from "@tanstack/react-query";
import { useBrand } from "@/features/platform/brand";
import { inquiriesApi } from "@/features/workflow/inquiries/api";

export const inquiryListKey = (brandId: number) => ["inquiries", "list", brandId] as const;

export const INQUIRY_LIST_STALE_MS = 5 * 60 * 1000;

export function useInquiriesList() {
  const { currentBrandId } = useBrand();
  const brandId = currentBrandId ?? undefined;

  return useQuery({
    queryKey: brandId ? inquiryListKey(brandId) : ["inquiries", "list", "none"],
    queryFn: () => inquiriesApi.getAll(),
    enabled: !!brandId,
    staleTime: INQUIRY_LIST_STALE_MS,
  });
}
