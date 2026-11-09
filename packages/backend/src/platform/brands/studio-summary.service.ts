import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";

const OPEN_INQUIRY_LIMIT = 8;
const WAITING_PROPOSAL_LIMIT = 8;

@Injectable()
export class StudioSummaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async getSummary(brandId: number, crewId: number) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [inquiries, proposals, nextWedding, unreadNotifications, unsignedContracts] = await Promise.all([
      this.prisma.inquiries.findMany({
        where: {
          archived_at: null,
          status: { notIn: ["Booked", "Closed_Lost"] },
          contact: { brand_id: brandId },
        },
        orderBy: { id: "desc" },
        take: OPEN_INQUIRY_LIMIT,
        select: {
          id: true,
          status: true,
          wedding_date: true,
          contact: { select: { first_name: true, last_name: true } },
        },
      }),
      this.prisma.proposals.findMany({
        where: {
          status: "Sent",
          inquiry: { archived_at: null, contact: { brand_id: brandId } },
        },
        orderBy: { sent_at: "desc" },
        take: WAITING_PROPOSAL_LIMIT,
        select: {
          id: true,
          title: true,
          inquiry_id: true,
          inquiry: {
            select: { contact: { select: { first_name: true, last_name: true } } },
          },
        },
      }),
      this.prisma.projects.findFirst({
        where: {
          brand_id: brandId,
          status: "Active",
          archived_at: null,
          wedding_date: { gte: startOfToday },
        },
        orderBy: { wedding_date: "asc" },
        select: {
          id: true,
          project_name: true,
          wedding_date: true,
          contact: { select: { first_name: true, last_name: true } },
        },
      }),
      this.notifications.list(crewId, { unreadOnly: true, limit: OPEN_INQUIRY_LIMIT }),
      this.prisma.contracts.findMany({
        where: {
          status: "Sent",
          inquiry: { archived_at: null, contact: { brand_id: brandId } },
        },
        orderBy: { sent_at: "desc" },
        take: OPEN_INQUIRY_LIMIT,
        select: {
          id: true,
          title: true,
          inquiry_id: true,
          inquiry: { select: { contact: { select: { first_name: true, last_name: true } } } },
        },
      }),
    ]);

    return {
      openInquiries: inquiries.map((inquiry) => ({
        id: inquiry.id,
        status: inquiry.status,
        weddingDate: inquiry.wedding_date,
        name: coupleName(inquiry.contact),
      })),
      proposalsWaiting: proposals.map((proposal) => ({
        id: proposal.id,
        inquiryId: proposal.inquiry_id,
        title: proposal.title,
        name: coupleName(proposal.inquiry.contact),
      })),
      nextWedding: nextWedding
        ? {
            id: nextWedding.id,
            weddingDate: nextWedding.wedding_date,
            name: nextWedding.project_name?.trim() || coupleName(nextWedding.contact),
          }
        : null,
      notifications: unreadNotifications.map((row) => ({
        id: row.id,
        message: row.message,
        linkUrl: row.link_url,
        createdAt: row.created_at,
      })),
      unsignedContracts: unsignedContracts.map((contract) => ({
        id: contract.id,
        inquiryId: contract.inquiry_id,
        title: contract.title,
        name: coupleName(contract.inquiry.contact),
      })),
    };
  }
}

function coupleName(contact: { first_name: string | null; last_name: string | null } | null): string {
  const name = [contact?.first_name, contact?.last_name].filter(Boolean).join(" ").trim();
  return name || "Untitled";
}
