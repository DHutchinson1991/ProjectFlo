import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(crewId: number | undefined, action: string, details: { brand_id: number } & Record<string, unknown>) {
    try {
      await this.prisma.audit_log.create({
        data: {
          crew_id: crewId ?? null,
          action,
          details: details as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      this.logger.warn(`Audit skipped for ${action}: ${message}`);
    }
  }

  async recent(brandId: number) {
    const rows = await this.prisma.audit_log.findMany({
      where: { details: { path: ["brand_id"], equals: brandId } },
      orderBy: { timestamp: "desc" },
      take: 12,
      include: {
        crew: { select: { contact: { select: { first_name: true, last_name: true } } } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      timestamp: row.timestamp,
      actor: [row.crew?.contact.first_name, row.crew?.contact.last_name].filter(Boolean).join(" ") || "Someone",
    }));
  }
}
