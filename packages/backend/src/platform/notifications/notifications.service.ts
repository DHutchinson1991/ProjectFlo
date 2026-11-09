import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { MailService } from "../auth/mail.service";

const ALERT_ROLES = new Set(["Owner", "Admin", "Global Admin"]);
const DIGEST_ROLES = new Set(["Owner", "Global Admin"]);

type Notice = { message: string; linkUrl: string };

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  /** Never throws. A failed notice must not fail the couple's request. */
  async notifyInquiry(inquiryId: number, build: (name: string) => Notice) {
    try {
      const inquiry = await this.prisma.inquiries.findUnique({
        where: { id: inquiryId },
        select: { contact: { select: { brand_id: true, first_name: true, last_name: true } } },
      });
      const brandId = inquiry?.contact.brand_id;
      if (!brandId) return;
      const name = coupleName(inquiry.contact);
      const notice = build(name);
      await this.fanOut(brandId, notice);
    } catch (error) {
      this.logger.warn(`Notification skipped for inquiry ${inquiryId}: ${errorMessage(error)}`);
    }
  }

  async list(crewId: number, options?: { unreadOnly?: boolean; limit?: number }) {
    return this.prisma.notifications.findMany({
      where: {
        recipient_crew_id: crewId,
        ...(options?.unreadOnly ? { is_read: false } : {}),
      },
      orderBy: { created_at: "desc" },
      take: options?.limit ?? 20,
      select: { id: true, message: true, is_read: true, created_at: true, link_url: true },
    });
  }

  async unreadCount(crewId: number) {
    return this.prisma.notifications.count({
      where: { recipient_crew_id: crewId, is_read: false },
    });
  }

  async markRead(crewId: number, id: number) {
    const row = await this.prisma.notifications.findFirst({
      where: { id, recipient_crew_id: crewId },
      select: { id: true },
    });
    if (!row) throw new NotFoundException("Notification not found");
    await this.prisma.notifications.update({ where: { id }, data: { is_read: true } });
    return { read: true };
  }

  async markAllRead(crewId: number) {
    await this.prisma.notifications.updateMany({
      where: { recipient_crew_id: crewId, is_read: false },
      data: { is_read: true },
    });
    return { read: true };
  }

  async sendWeeklyDigests() {
    const today = londonDay();
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const until = new Date();
    until.setDate(until.getDate() + 14);

    const members = await this.prisma.brandMember.findMany({
      where: { is_active: true },
      include: {
        brand: { select: { id: true, name: true, display_name: true } },
        crew: {
          include: {
            contact: {
              include: { user_account: { include: { system_role: true } } },
            },
          },
        },
      },
    });

    const sentAccounts = new Set<number>();
    for (const member of members) {
      const account = member.crew.contact.user_account;
      const role = account?.system_role?.name;
      if (!account || account.archived_at || account.invite_pending) continue;
      if (!account.weekly_digest || !role || !DIGEST_ROLES.has(role)) continue;
      if (account.digest_sent_on && londonDay(account.digest_sent_on) === today) continue;
      const email = member.crew.contact.email;
      if (!email) continue;

      const brandName = member.brand.display_name || member.brand.name;
      try {
        const text = await this.digestBody(member.brand_id, brandName, since, until);
        await this.mail.send({
          to: email,
          subject: `${brandName} this week`,
          text,
        });
        sentAccounts.add(account.id);
      } catch (error) {
        this.logger.warn(`Digest skipped for ${email}: ${errorMessage(error)}`);
      }
    }

    if (sentAccounts.size) {
      await this.prisma.userAccount.updateMany({
        where: { id: { in: [...sentAccounts] } },
        data: { digest_sent_on: new Date() },
      });
    }
  }

  private async fanOut(brandId: number, notice: Notice) {
    const recipients = await this.recipients(brandId, ALERT_ROLES);
    const link = `${this.frontendUrl()}${notice.linkUrl}`;
    for (const person of recipients) {
      await this.prisma.notifications.create({
        data: {
          recipient_crew_id: person.crewId,
          message: notice.message,
          link_url: notice.linkUrl,
        },
      });
      if (!person.emailAlerts || !person.email) continue;
      try {
        await this.mail.send({
          to: person.email,
          subject: notice.message,
          text: `${notice.message}\n${link}`,
        });
      } catch (error) {
        this.logger.warn(`Alert email skipped for ${person.email}: ${errorMessage(error)}`);
      }
    }
  }

  private async recipients(brandId: number, roles: Set<string>) {
    const members = await this.prisma.brandMember.findMany({
      where: { brand_id: brandId, is_active: true },
      include: {
        crew: {
          include: {
            contact: { include: { user_account: { include: { system_role: true } } } },
          },
        },
      },
    });
    return members.flatMap((member) => {
      const account = member.crew.contact.user_account;
      const role = account?.system_role?.name;
      if (!account || account.archived_at || account.invite_pending || !role || !roles.has(role)) {
        return [];
      }
      return [{
        crewId: member.crew_id,
        email: member.crew.contact.email,
        emailAlerts: account.email_alerts,
      }];
    });
  }

  private async digestBody(brandId: number, brandName: string, since: Date, until: Date) {
    const [inquiries, proposals, weddings] = await Promise.all([
      this.prisma.inquiry_wizard_submissions.findMany({
        where: { brand_id: brandId, submitted_at: { gte: since }, inquiry_id: { not: null } },
        orderBy: { submitted_at: "desc" },
        take: 20,
        select: { inquiry: { select: { contact: { select: { first_name: true, last_name: true } } } } },
      }),
      this.prisma.proposals.findMany({
        where: { status: "Sent", inquiry: { archived_at: null, contact: { brand_id: brandId } } },
        take: 20,
        select: { title: true, inquiry: { select: { contact: { select: { first_name: true, last_name: true } } } } },
      }),
      this.prisma.projects.findMany({
        where: {
          brand_id: brandId,
          status: "Active",
          archived_at: null,
          wedding_date: { gte: new Date(), lte: until },
        },
        orderBy: { wedding_date: "asc" },
        take: 20,
        select: { project_name: true, wedding_date: true, contact: { select: { first_name: true, last_name: true } } },
      }),
    ]);

    const inquiryLines = inquiries.map((row) => coupleName(row.inquiry?.contact ?? null));
    const proposalLines = proposals.map((row) => `${coupleName(row.inquiry.contact)} — ${row.title}`);
    const weddingLines = weddings.map((row) => {
      const when = row.wedding_date ? row.wedding_date.toISOString().slice(0, 10) : "";
      return `${row.project_name?.trim() || coupleName(row.contact)} ${when}`.trim();
    });

    return [
      `${brandName}`,
      "",
      "New inquiries",
      linesOrNone(inquiryLines),
      "",
      "Proposals still out",
      linesOrNone(proposalLines),
      "",
      "Weddings in the next fourteen days",
      linesOrNone(weddingLines),
    ].join("\n");
  }

  private frontendUrl() {
    return this.config.get<string>("FRONTEND_URL") ?? "http://localhost:3001";
  }
}

function coupleName(contact: { first_name: string | null; last_name: string | null } | null): string {
  const name = [contact?.first_name, contact?.last_name].filter(Boolean).join(" ").trim();
  return name || "A couple";
}

function linesOrNone(lines: string[]) {
  return lines.length ? lines.map((line) => `- ${line}`).join("\n") : "- None";
}

function londonDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "unknown error";
}
