"use client";

import { type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Box, CircularProgress, Stack, Typography } from "@mui/material";
import { apiClient } from "@/shared/api/client";
import { useBrand } from "@/features/platform/brand";
import { studioSummaryKey, STUDIO_SUMMARY_STALE_MS } from "./summary-key";

interface SummaryInquiry {
    id: number;
    status: string;
    weddingDate: string | null;
    name: string;
}

interface SummaryProposal {
    id: number;
    inquiryId: number;
    title: string;
    name: string;
}

interface SummaryWedding {
    id: number;
    weddingDate: string;
    name: string;
}

interface SummaryNotice {
    id: number;
    message: string;
    linkUrl: string | null;
    createdAt: string | null;
}

interface SummaryContract {
    id: number;
    inquiryId: number;
    title: string;
    name: string;
}

interface StudioSummary {
    openInquiries: SummaryInquiry[];
    proposalsWaiting: SummaryProposal[];
    nextWedding: SummaryWedding | null;
    notifications: SummaryNotice[];
    unsignedContracts: SummaryContract[];
}

function formatDate(value: string | null): string {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function statusLabel(status: string): string {
    return status.replace(/_/g, " ");
}

export default function StudioHome() {
    const { currentBrand } = useBrand();
    const brandId = currentBrand?.id;
    const summaryQuery = useQuery({
        queryKey: brandId ? studioSummaryKey(brandId) : ["studio", "summary", "none"],
        queryFn: () => apiClient.get<StudioSummary>("/api/studio/summary"),
        enabled: !!brandId,
        staleTime: STUDIO_SUMMARY_STALE_MS,
    });
    const summary = summaryQuery.data ?? null;
    const error = summaryQuery.isError ? "Could not load this brand's studio." : null;

    if (error) {
        return <Typography color="text.secondary">{error}</Typography>;
    }

    if (!summary) {
        return <CircularProgress size={28} />;
    }

    const counts = [
        { label: "Open inquiries", value: summary.openInquiries.length },
        { label: "Proposals waiting", value: summary.proposalsWaiting.length },
        { label: "Contracts out", value: summary.unsignedContracts.length },
        { label: "Unread", value: summary.notifications.length },
    ];

    return (
        <Stack spacing={4}>
            <Box>
                <Typography variant="h4" component="h1" fontWeight={700} gutterBottom>
                    {summary.nextWedding ? summary.nextWedding.name : "Studio"}
                </Typography>
                {summary.nextWedding ? (
                    <Row
                        href={`/projects/${summary.nextWedding.id}`}
                        title="Next wedding"
                        detail={formatDate(summary.nextWedding.weddingDate)}
                    />
                ) : (
                    <Empty>No wedding is booked ahead.</Empty>
                )}
            </Box>

            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, gap: 1.5 }}>
                {counts.map((count) => (
                    <Box key={count.label} sx={{ px: 2, py: 1.5, borderRadius: 2, border: 1, borderColor: "divider" }}>
                        <Typography variant="h5" fontWeight={700}>{count.value}</Typography>
                        <Typography variant="caption" color="text.secondary">{count.label}</Typography>
                    </Box>
                ))}
            </Box>

            <Section title="Contracts waiting for a signature">
                {summary.unsignedContracts.length === 0 ? (
                    <Empty>No contracts are out for signature.</Empty>
                ) : (
                    summary.unsignedContracts.map((contract) => (
                        <Row
                            key={contract.id}
                            href={`/inquiries/${contract.inquiryId}/contracts/${contract.id}`}
                            title={contract.name}
                            detail={contract.title}
                        />
                    ))
                )}
            </Section>

            <Section title="Open inquiries">
                {summary.openInquiries.length === 0 ? (
                    <Empty>No open inquiries.</Empty>
                ) : (
                    summary.openInquiries.map((inquiry) => (
                        <Row
                            key={inquiry.id}
                            href={`/inquiries/${inquiry.id}`}
                            title={inquiry.name}
                            detail={[statusLabel(inquiry.status), formatDate(inquiry.weddingDate)].filter(Boolean).join(" · ")}
                        />
                    ))
                )}
            </Section>

            <Section title="Proposals waiting on the couple">
                {summary.proposalsWaiting.length === 0 ? (
                    <Empty>No proposals are waiting.</Empty>
                ) : (
                    summary.proposalsWaiting.map((proposal) => (
                        <Row
                            key={proposal.id}
                            href={`/inquiries/${proposal.inquiryId}/proposals/${proposal.id}`}
                            title={proposal.name}
                            detail={proposal.title}
                        />
                    ))
                )}
            </Section>

            <Section title="Needs your attention">
                {summary.notifications.length === 0 ? (
                    <Empty>Nothing new from a couple.</Empty>
                ) : (
                    summary.notifications.map((notice) => (
                        <Row
                            key={notice.id}
                            href={notice.linkUrl || "/dashboard"}
                            title={notice.message}
                            detail={formatDate(notice.createdAt)}
                        />
                    ))
                )}
            </Section>
        </Stack>
    );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Box>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.25 }}>
                {title}
            </Typography>
            <Stack spacing={1}>{children}</Stack>
        </Box>
    );
}

function Row({ href, title, detail }: { href: string; title: string; detail: string }) {
    return (
        <Box
            component={Link}
            href={href}
            sx={{
                display: "block",
                px: 2,
                py: 1.5,
                borderRadius: 2,
                border: 1,
                borderColor: "divider",
                textDecoration: "none",
                color: "inherit",
                "&:hover": { borderColor: "primary.main" },
            }}
        >
            <Typography variant="body2" fontWeight={600}>{title}</Typography>
            {detail && (
                <Typography variant="caption" color="text.secondary">{detail}</Typography>
            )}
        </Box>
    );
}

function Empty({ children }: { children: string }) {
    return <Typography variant="body2" color="text.secondary">{children}</Typography>;
}
