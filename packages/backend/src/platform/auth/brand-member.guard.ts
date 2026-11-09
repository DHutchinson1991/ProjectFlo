import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { BrandAccessService } from "./brand-access.service";
import { SessionService } from "./session.service";

const PUBLIC_PREFIXES = [
  "/api/auth",
  "/api/inquiry-wizard/share",
  "/api/proposals/share",
  "/api/client-portal",
  "/api/signing",
  "/api/stripe/webhook",
];

type RequestLike = {
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown>;
  body?: unknown;
  params?: Record<string, unknown>;
  path?: string;
  url?: string;
  originalUrl?: string;
  user?: { id?: number };
};

export function requestPath(req: RequestLike): string {
  const raw = req.path || req.originalUrl || req.url || "";
  return raw.split("?")[0];
}

export function isPublicBrandPath(path: string): boolean {
  return PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function parseBrandId(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new BadRequestException("Invalid brand id");
  }
  return parsed;
}

/** Brand ids named on a studio request. Public token routes are not included. */
export function brandIdsFromRequest(req: RequestLike): number[] {
  const path = requestPath(req);
  if (isPublicBrandPath(path)) return [];

  const ids = new Set<number>();
  const header = parseBrandId(req.headers?.["x-brand-context"]);
  const query = parseBrandId(req.query?.brandId);
  const param = parseBrandId(req.params?.brandId);
  const body =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? parseBrandId((req.body as { brand_id?: unknown }).brand_id)
      : undefined;
  const brandPath = path.match(/\/api\/brands\/(\d+)(?:\/|$)/);
  const pathId = brandPath ? parseBrandId(brandPath[1]) : undefined;

  for (const id of [header, query, param, body, pathId]) {
    if (id !== undefined) ids.add(id);
  }
  return [...ids];
}

@Injectable()
export class BrandMemberGuard implements CanActivate {
  constructor(
    private readonly access: BrandAccessService,
    private readonly jwtService: JwtService,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestLike>();
    const brandIds = brandIdsFromRequest(req);
    if (brandIds.length === 0) return true;

    const userId = req.user?.id ?? (await this.userIdFromAuthorization(req));
    if (!userId) return true;

    for (const brandId of brandIds) {
      await this.access.assertMember(userId, brandId);
    }
    return true;
  }

  private async userIdFromAuthorization(req: RequestLike): Promise<number | null> {
    const header = req.headers?.authorization;
    const value = Array.isArray(header) ? header[0] : header;
    if (!value?.startsWith("Bearer ")) return null;
    try {
      const payload = await this.jwtService.verifyAsync<{ sub?: number; sid?: number }>(value.slice(7));
      if (typeof payload.sub !== "number") return null;
      if (typeof payload.sid !== "number") {
        throw new UnauthorizedException("Session ended");
      }
      await this.sessions.assertActive(payload.sid);
      return payload.sub;
    } catch {
      return null;
    }
  }
}
