import { ForbiddenException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class BrandAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async assertMember(userId: number, brandId: number): Promise<void> {
    const crew = await this.prisma.crew.findUnique({
      where: { id: userId },
      include: {
        contact: {
          include: {
            user_account: { include: { system_role: true } },
          },
        },
      },
    });

    if (crew?.contact.user_account?.system_role?.name === "Global Admin") {
      return;
    }

    const membership = await this.prisma.brandMember.findFirst({
      where: { crew_id: userId, brand_id: brandId, is_active: true },
      select: { id: true },
    });

    if (!membership) {
      throw new ForbiddenException("Access denied to this brand");
    }
  }
}
