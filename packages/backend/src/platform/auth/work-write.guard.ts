import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../prisma/prisma.service";
import { permissionNames } from "./auth.service";
import { isPublicBrandPath, requestPath } from "./brand-member.guard";
import { SessionService } from "./session.service";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Writes these prefixes use their own permission checks, or belong to the signed-in person. */
const OWN_PERMISSION_PREFIXES = [
  "/api/notifications",
  "/api/brands",
  "/api/user-accounts",
  "/api/roles",
];

type RequestLike = {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  path?: string;
  url?: string;
  originalUrl?: string;
};

export function writeNeedsManageWork(method: string | undefined, path: string): boolean {
  if (!method || SAFE_METHODS.has(method.toUpperCase())) return false;
  if (isPublicBrandPath(path)) return false;
  return !OWN_PERMISSION_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

@Injectable()
export class WorkWriteGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestLike>();
    const path = requestPath(req);
    if (!writeNeedsManageWork(req.method, path)) return true;

    const header = req.headers?.authorization;
    const value = Array.isArray(header) ? header[0] : header;
    if (!value?.startsWith("Bearer ")) {
      throw new UnauthorizedException();
    }

    let payload: { sub?: number; sid?: number };
    try {
      payload = await this.jwtService.verifyAsync(value.slice(7));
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
                system_role: { include: { role_permissions: { include: { permission: true } } } },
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
    if (permissionNames(account.system_role).includes("manage_work")) return true;
    throw new ForbiddenException("You do not have permission to change that");
  }
}
