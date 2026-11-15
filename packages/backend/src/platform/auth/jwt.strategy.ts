// packages/backend/src/platform/auth/jwt.strategy.ts
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { PrismaService } from "../../platform/prisma/prisma.service";
import { permissionNames } from "./auth.service";
import { SessionService } from "./session.service";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
    private sessions: SessionService,
  ) {
    const secret = configService.get<string>("JWT_SECRET");
    if (!secret) {
      throw new Error("JWT_SECRET is not defined in environment variables");
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  // This method is called by Passport after it successfully validates the token.
  // The return value is what NestJS attaches to the `request.user` object.
  async validate(payload: { sub: number; email: string; role: string; sid?: number }) {
    if (typeof payload.sid !== "number") return null;
    try {
      await this.sessions.assertActive(payload.sid);
    } catch (error) {
      // Only a revoked or expired session is a 401. A database outage must stay a 503.
      if (error instanceof UnauthorizedException) return null;
      throw error;
    }

    const crew = await this.prisma.crew.findUnique({
      where: { id: payload.sub },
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

    const account = crew?.contact.user_account;
    if (!crew || !account || account.archived_at || account.invite_pending) {
      return null;
    }

    const role = account.system_role;
    return {
      id: crew.id,
      userId: crew.id,
      accountId: account.id,
      sessionId: payload.sid,
      email: crew.contact.email,
      first_name: crew.contact.first_name,
      last_name: crew.contact.last_name,
      phone_number: crew.contact.phone_number,
      roles: [role?.name || "User"],
      permissions: permissionNames(role),
      email_alerts: account.email_alerts,
      weekly_digest: account.weekly_digest,
    };
  }
}
