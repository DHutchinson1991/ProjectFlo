import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { auth_token_kind, contacts_type } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { AuthService } from "./auth.service";
import { MailService } from "./mail.service";
import { newRawToken, SessionMeta, tokenHash } from "./session.service";

const INVITE_MS = 7 * 24 * 60 * 60 * 1000;
const SALT_ROUNDS = 10;

@Injectable()
export class InviteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly auth: AuthService,
  ) {}

  async create(brandId: number, input: {
    email: string;
    first_name: string;
    last_name?: string;
    role_id: number;
  }) {
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.contacts.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException("That email is already in use");
    }

    const role = await this.prisma.systemRole.findFirst({
      where: { id: input.role_id, brand_id: brandId },
    });
    if (!role) {
      throw new BadRequestException("Choose a role from this brand");
    }

    const brand = await this.prisma.brands.findUnique({ where: { id: brandId } });
    if (!brand) {
      throw new BadRequestException("Brand not found");
    }

    const raw = newRawToken();
    const contact = await this.prisma.contacts.create({
      data: {
        email,
        first_name: input.first_name.trim(),
        last_name: input.last_name?.trim() || null,
        type: contacts_type.Crew,
        brand_id: brandId,
        user_account: {
          create: {
            password_hash: await bcrypt.hash(randomBytes(32).toString("hex"), SALT_ROUNDS),
            system_role_id: role.id,
            invite_pending: true,
          },
        },
        crew: { create: {} },
      },
      include: { user_account: true, crew: true },
    });

    await this.prisma.brandMember.create({
      data: { crew_id: contact.crew!.id, brand_id: brandId, is_active: true },
    });
    await this.prisma.authToken.create({
      data: {
        kind: auth_token_kind.invite,
        token_hash: tokenHash(raw),
        user_account_id: contact.user_account!.id,
        expires_at: new Date(Date.now() + INVITE_MS),
      },
    });

    const acceptUrl = `${this.frontendUrl()}/accept-invite/${raw}`;
    const brandName = brand.display_name || brand.name;
    const mailed = await this.mail.send({
      to: email,
      subject: `Join ${brandName}`,
      text: `${input.first_name.trim()}, you're invited to ${brandName}.\nSet your password: ${acceptUrl}\nThis link expires in 7 days and can be used once.`,
    });

    return {
      invited: true,
      ...(mailed.delivered ? {} : { acceptUrl }),
    };
  }

  async preview(rawToken: string) {
    const token = await this.findLiveInvite(rawToken);
    if (!token) {
      throw new BadRequestException("This invite is no longer valid");
    }
    const account = await this.prisma.userAccount.findUnique({
      where: { id: token.user_account_id },
      include: {
        contact: {
          include: {
            crew: { include: { brand_memberships: { include: { brand: true } } } },
          },
        },
      },
    });
    const membership = account?.contact.crew?.brand_memberships[0];
    return {
      first_name: account?.contact.first_name ?? "",
      email: account?.contact.email ?? "",
      brand_name: membership?.brand.display_name || membership?.brand.name || "",
    };
  }

  async accept(rawToken: string, password: string, meta: SessionMeta) {
    const token = await this.findLiveInvite(rawToken);
    if (!token) {
      throw new BadRequestException("This invite is no longer valid");
    }

    const account = await this.prisma.userAccount.findUnique({
      where: { id: token.user_account_id },
      include: { contact: { include: { crew: true } } },
    });
    if (!account?.contact.crew) {
      throw new BadRequestException("This invite is no longer valid");
    }

    await this.prisma.$transaction([
      this.prisma.userAccount.update({
        where: { id: account.id },
        data: {
          password_hash: await bcrypt.hash(password, SALT_ROUNDS),
          invite_pending: false,
        },
      }),
      this.prisma.authToken.update({
        where: { id: token.id },
        data: { used_at: new Date() },
      }),
    ]);

    return this.auth.openSession(account.contact.crew.id, meta);
  }

  private async findLiveInvite(rawToken: string) {
    const token = await this.prisma.authToken.findUnique({
      where: { token_hash: tokenHash(rawToken) },
    });
    if (!token || token.kind !== auth_token_kind.invite || token.used_at || token.expires_at.getTime() <= Date.now()) {
      return null;
    }
    return token;
  }

  private frontendUrl() {
    return this.config.get<string>("FRONTEND_URL") ?? "http://localhost:3001";
  }
}
