import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../../prisma/prisma.service";
import { PERMISSIONS_KEY } from "../permissions";
import { SessionService } from "../session.service";

type RequestLike = {
  headers?: Record<string, string | string[] | undefined>;
};

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;

    const req = context.switchToHttp().getRequest<RequestLike>();
    const header = req.headers?.authorization;
    const value = Array.isArray(header) ? header[0] : header;
    if (!value?.startsWith("Bearer ")) {
      throw new UnauthorizedException();
    }

    let payload: { sub?: number; sid?: number };
    try {
      payload = await this.jwt.verifyAsync(value.slice(7));
    } catch {
      throw new UnauthorizedException();
    }
    if (typeof payload.sub !== "number" || typeof payload.sid !== "number") {
      throw new UnauthorizedException();
    }
    await this.sessions.assertActive(payload.sid);

    const crew = await this.prisma.crew.findUnique({
      where: { id: payload.sub },
      include: {
        contact: {
          include: {
            user_account: {
              include: {
                system_role: {
                  include: { role_permissions: { include: { permission: true } } },
                },
              },
            },
          },
        },
      },
    });

    const account = crew?.contact.user_account;
    if (!account || account.archived_at || account.invite_pending) {
      throw new UnauthorizedException();
    }
    if (account.system_role?.name === "Global Admin") return true;

    const held = new Set(
      account.system_role?.role_permissions.map((row) => row.permission.action_name) ?? [],
    );
    if (required.every((name) => held.has(name))) return true;
    throw new ForbiddenException("You do not have permission to do that");
  }
}
