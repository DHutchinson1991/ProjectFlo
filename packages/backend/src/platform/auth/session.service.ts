import { Injectable, UnauthorizedException } from "@nestjs/common";
import { createHash, randomBytes } from "crypto";
import { PrismaService } from "../prisma/prisma.service";

const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

export function tokenHash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function newRawToken(): string {
  return randomBytes(32).toString("base64url");
}

export interface SessionMeta {
  userAgent?: string;
  ip?: string;
}

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  async open(userAccountId: number, meta: SessionMeta) {
    return this.prisma.authSession.create({
      data: {
        user_account_id: userAccountId,
        refresh_token_hash: tokenHash(randomBytes(32).toString("hex")),
        user_agent: meta.userAgent?.slice(0, 500) ?? null,
        ip: meta.ip?.slice(0, 80) ?? null,
        expires_at: new Date(Date.now() + REFRESH_MS),
      },
    });
  }

  async bindRefresh(sessionId: number, refreshToken: string) {
    await this.prisma.authSession.update({
      where: { id: sessionId },
      data: { refresh_token_hash: tokenHash(refreshToken), last_used_at: new Date() },
    });
  }

  async assertActive(sessionId: number) {
    const session = await this.prisma.authSession.findUnique({ where: { id: sessionId } });
    if (!session || session.revoked_at || session.expires_at.getTime() <= Date.now()) {
      throw new UnauthorizedException("Session ended");
    }
    return session;
  }

  /**
   * Accepts the current refresh token. A mismatch or a token for a revoked session is rejected.
   * A mismatch also revokes the session so a stolen earlier token cannot be reused.
   */
  async rotate(sessionId: number, refreshToken: string) {
    const session = await this.prisma.authSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    const matches = tokenHash(refreshToken) === session.refresh_token_hash;
    const expired = session.expires_at.getTime() <= Date.now();
    if (!matches || session.revoked_at || expired) {
      if (!session.revoked_at) {
        await this.prisma.authSession.update({
          where: { id: session.id },
          data: { revoked_at: new Date() },
        });
      }
      throw new UnauthorizedException("Invalid refresh token");
    }

    return session;
  }

  async revoke(sessionId: number, userAccountId: number) {
    const session = await this.prisma.authSession.findUnique({ where: { id: sessionId } });
    if (!session || session.user_account_id !== userAccountId || session.revoked_at) return;
    await this.prisma.authSession.update({
      where: { id: sessionId },
      data: { revoked_at: new Date() },
    });
  }

  async revokeAll(userAccountId: number) {
    await this.prisma.authSession.updateMany({
      where: { user_account_id: userAccountId, revoked_at: null },
      data: { revoked_at: new Date() },
    });
  }

  async list(userAccountId: number, currentSessionId?: number) {
    const rows = await this.prisma.authSession.findMany({
      where: {
        user_account_id: userAccountId,
        revoked_at: null,
        expires_at: { gt: new Date() },
      },
      orderBy: { last_used_at: "desc" },
    });

    return rows.map((row) => ({
      id: row.id,
      user_agent: row.user_agent,
      ip: row.ip,
      created_at: row.created_at,
      last_used_at: row.last_used_at,
      current: row.id === currentSessionId,
    }));
  }
}
