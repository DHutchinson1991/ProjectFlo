import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { auth_token_kind } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../../platform/prisma/prisma.service";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { MailService } from "./mail.service";
import { STUDIO_PERMISSIONS } from "./permissions";
import { newRawToken, SessionMeta, SessionService, tokenHash } from "./session.service";

const SALT_ROUNDS = 10;
const RESET_MS = 60 * 60 * 1000;
const ALERT_ROLES = new Set(["Owner", "Admin", "Global Admin"]);

type CrewWithAccount = {
  id: number;
  contact: {
    email: string;
    first_name: string | null;
    last_name: string | null;
    user_account: {
      id: number;
      password_hash: string;
      archived_at: Date | null;
      invite_pending: boolean;
      system_role: {
        name: string;
        role_permissions?: { permission: { action_name: string } }[];
      } | null;
    } | null;
  };
};

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private sessions: SessionService,
    private mail: MailService,
    private config: ConfigService,
  ) {}

  async signIn(email: string, pass: string, meta: SessionMeta = {}) {
    const userContact = await this.prisma.contacts.findUnique({
      where: { email },
      include: {
        user_account: { include: { system_role: true } },
        crew: true,
      },
    });

    const account = userContact?.user_account;
    const crew = userContact?.crew;
    if (!account?.password_hash || !crew) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const isMatch = await bcrypt.compare(pass, account.password_hash);
    if (!isMatch || account.archived_at || account.invite_pending) {
      throw new UnauthorizedException("Invalid credentials");
    }

    return this.openSession(crew.id, meta);
  }

  async refreshToken(refreshToken: string) {
    let payload: { sub?: number; sid?: number };
    try {
      payload = await this.jwtService.verifyAsync(refreshToken);
    } catch {
      throw new UnauthorizedException("Invalid refresh token");
    }
    if (typeof payload.sid !== "number" || typeof payload.sub !== "number") {
      throw new UnauthorizedException("Invalid refresh token");
    }

    await this.sessions.rotate(payload.sid, refreshToken);

    const crew = await this.loadCrew(payload.sub);
    const account = crew?.contact.user_account;
    if (!crew || !account || account.archived_at || account.invite_pending) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    return this.signTokens(crew, payload.sid);
  }

  async logout(sessionId: number | undefined, accountId: number | undefined) {
    if (sessionId && accountId) {
      await this.sessions.revoke(sessionId, accountId);
    }
    return { revoked: true };
  }

  async listSessions(accountId: number, sessionId?: number) {
    return this.sessions.list(accountId, sessionId);
  }

  async revokeSession(accountId: number, sessionId: number) {
    await this.sessions.revoke(sessionId, accountId);
    return { revoked: true };
  }

  /**
   * Signed-in password change. Every session for the account is revoked,
   * including the one that submitted the change.
   * A wrong current password is a 400 so the client does not treat it as a logout.
   */
  async changePassword(crewId: number, currentPassword: string, newPassword: string) {
    const crew = await this.prisma.crew.findUnique({
      where: { id: crewId },
      include: { contact: { include: { user_account: true } } },
    });
    const account = crew?.contact.user_account;
    if (!account?.password_hash) {
      throw new NotFoundException("Account not found");
    }

    const matches = await bcrypt.compare(currentPassword, account.password_hash);
    if (!matches) {
      throw new BadRequestException("Current password is incorrect");
    }

    await this.prisma.userAccount.update({
      where: { id: account.id },
      data: { password_hash: await bcrypt.hash(newPassword, SALT_ROUNDS) },
    });
    await this.sessions.revokeAll(account.id);
    return { updated: true };
  }

  async updateProfile(crewId: number, dto: UpdateProfileDto) {
    const crew = await this.prisma.crew.findUnique({
      where: { id: crewId },
      include: {
        contact: {
          include: {
            user_account: {
              include: {
                system_role: { include: { role_permissions: { include: { permission: true } } } },
              },
            },
          },
        },
      },
    });
    if (!crew) {
      throw new NotFoundException("Account not found");
    }

    if (dto.email && dto.email !== crew.contact.email) {
      const taken = await this.prisma.contacts.findFirst({
        where: { email: dto.email, NOT: { id: crew.contact_id } },
        select: { id: true },
      });
      if (taken) {
        throw new ConflictException("That email is already in use");
      }
    }

    const data: {
      first_name?: string;
      last_name?: string;
      email?: string;
      phone_number?: string;
    } = {};
    if (dto.first_name !== undefined) data.first_name = dto.first_name;
    if (dto.last_name !== undefined) data.last_name = dto.last_name;
    if (dto.email !== undefined) data.email = dto.email;
    if (dto.phone_number !== undefined) data.phone_number = dto.phone_number;

    const contact = Object.keys(data).length
      ? await this.prisma.contacts.update({
          where: { id: crew.contact_id },
          data,
        })
      : crew.contact;

    const account = crew.contact.user_account;
    const role = account?.system_role;
    let emailAlerts = account?.email_alerts ?? true;
    let weeklyDigest = account?.weekly_digest ?? false;
    if (dto.email_alerts !== undefined || dto.weekly_digest !== undefined) {
      if (!account || !ALERT_ROLES.has(role?.name ?? "")) {
        throw new ForbiddenException("You do not receive studio alerts");
      }
      const saved = await this.prisma.userAccount.update({
        where: { id: account.id },
        data: {
          ...(dto.email_alerts !== undefined ? { email_alerts: dto.email_alerts } : {}),
          ...(dto.weekly_digest !== undefined ? { weekly_digest: dto.weekly_digest } : {}),
        },
      });
      emailAlerts = saved.email_alerts;
      weeklyDigest = saved.weekly_digest;
    }

    return {
      id: crew.id,
      userId: crew.id,
      email: contact.email,
      first_name: contact.first_name,
      last_name: contact.last_name,
      phone_number: contact.phone_number,
      roles: [role?.name || "User"],
      permissions: permissionNames(role),
      email_alerts: emailAlerts,
      weekly_digest: weeklyDigest,
    };
  }

  async forgotPassword(email: string) {
    const contact = await this.prisma.contacts.findUnique({
      where: { email: email.trim() },
      include: { user_account: true },
    });
    const account = contact?.user_account;
    if (account && !account.archived_at && !account.invite_pending) {
      const raw = newRawToken();
      await this.prisma.authToken.create({
        data: {
          kind: auth_token_kind.reset,
          token_hash: tokenHash(raw),
          user_account_id: account.id,
          expires_at: new Date(Date.now() + RESET_MS),
        },
      });
      const resetUrl = `${this.frontendUrl()}/reset-password/${raw}`;
      const mailed = await this.mail.send({
        to: contact.email,
        subject: "Reset your ProjectFlo password",
        text: `Reset your password: ${resetUrl}\nThis link expires in one hour and can be used once.`,
      });
      if (!mailed.delivered) {
        return { sent: true, resetUrl };
      }
    }
    return { sent: true };
  }

  async resetPassword(rawToken: string, password: string) {
    const token = await this.findLiveToken(rawToken, auth_token_kind.reset);
    if (!token) {
      throw new BadRequestException("This reset link is no longer valid");
    }

    await this.prisma.$transaction([
      this.prisma.userAccount.update({
        where: { id: token.user_account_id },
        data: { password_hash: await bcrypt.hash(password, SALT_ROUNDS) },
      }),
      this.prisma.authToken.update({
        where: { id: token.id },
        data: { used_at: new Date() },
      }),
    ]);
    await this.sessions.revokeAll(token.user_account_id);
    return { updated: true };
  }

  async openSession(crewId: number, meta: SessionMeta) {
    const crew = await this.loadCrew(crewId);
    const account = crew?.contact.user_account;
    if (!crew || !account || account.archived_at || account.invite_pending) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const session = await this.sessions.open(account.id, meta);
    return this.signTokens(crew, session.id);
  }

  private async signTokens(crew: CrewWithAccount, sessionId: number) {
    const roleName = crew.contact.user_account?.system_role?.name || "User";
    const payload = {
      sub: crew.id,
      email: crew.contact.email,
      role: roleName,
      sid: sessionId,
    };
    const access_token = await this.jwtService.signAsync(payload);
    const refresh_token = await this.jwtService.signAsync(payload, { expiresIn: "7d" });
    await this.sessions.bindRefresh(sessionId, refresh_token);

    return {
      access_token,
      refresh_token,
      user: {
        id: crew.id,
        email: crew.contact.email,
        first_name: crew.contact.first_name,
        last_name: crew.contact.last_name,
        roles: [roleName],
        permissions: permissionNames(crew.contact.user_account?.system_role),
      },
    };
  }

  private loadCrew(crewId: number) {
    return this.prisma.crew.findUnique({
      where: { id: crewId },
      include: {
        contact: {
          include: {
            user_account: {
              include: {
                system_role: { include: { role_permissions: { include: { permission: true } } } },
              },
            },
          },
        },
      },
    });
  }

  private async findLiveToken(rawToken: string, kind: auth_token_kind) {
    const token = await this.prisma.authToken.findUnique({
      where: { token_hash: tokenHash(rawToken) },
    });
    if (!token || token.kind !== kind || token.used_at || token.expires_at.getTime() <= Date.now()) {
      return null;
    }
    return token;
  }

  private frontendUrl() {
    return this.config.get<string>("FRONTEND_URL") ?? "http://localhost:3001";
  }
}

export function permissionNames(
  role: { name: string; role_permissions?: { permission: { action_name: string } }[] } | null | undefined,
): string[] {
  if (!role) return [];
  if (role.name === "Global Admin") return [...STUDIO_PERMISSIONS];
  return role.role_permissions?.map((row) => row.permission.action_name) ?? [];
}
