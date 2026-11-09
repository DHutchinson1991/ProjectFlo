import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { BrandAccessService } from "./brand-access.service";
import { BrandMemberGuard, brandIdsFromRequest, isPublicBrandPath } from "./brand-member.guard";

describe("brand ids on a studio request", () => {
  it("ignores public token routes", () => {
    expect(isPublicBrandPath("/api/proposals/share/abc")).toBe(true);
    expect(brandIdsFromRequest({
      path: "/api/inquiry-wizard/share/token",
      headers: { "x-brand-context": "4" },
      body: { brand_id: 9 },
    })).toEqual([]);
  });

  it("collects the header, the brand path, and a body id", () => {
    expect(brandIdsFromRequest({
      path: "/api/brands/3/settings",
      headers: { "x-brand-context": "3" },
      body: { brand_id: 3 },
    })).toEqual([3]);
  });

  it("rejects a brand id that is not a number", () => {
    expect(() => brandIdsFromRequest({
      path: "/api/inquiries",
      headers: { "x-brand-context": "moonrise" },
    })).toThrow(BadRequestException);
  });
});

describe("BrandMemberGuard", () => {
  const access = { assertMember: jest.fn() };
  const jwtService = { verifyAsync: jest.fn() };
  const sessions = { assertActive: jest.fn() };
  const guard = new BrandMemberGuard(access as unknown as BrandAccessService, jwtService as never, sessions as never);

  beforeEach(() => jest.clearAllMocks());

  function context(req: Record<string, unknown>) {
    return { switchToHttp: () => ({ getRequest: () => req }) } as never;
  }

  it("does nothing when the request names no brand", async () => {
    await expect(guard.canActivate(context({ path: "/api/auth/profile" }))).resolves.toBe(true);
    expect(access.assertMember).not.toHaveBeenCalled();
  });

  it("rejects a brand the caller is not a member of", async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 9, sid: 1 });
    access.assertMember.mockRejectedValue(new ForbiddenException("Access denied to this brand"));

    await expect(guard.canActivate(context({
      path: "/api/brands/4",
      headers: { authorization: "Bearer token" },
    }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(access.assertMember).toHaveBeenCalledWith(9, 4);
  });

  it("allows a member", async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 9, sid: 1 });
    access.assertMember.mockResolvedValue(undefined);

    await expect(guard.canActivate(context({
      path: "/api/inquiries",
      headers: { authorization: "Bearer token", "x-brand-context": "2" },
    }))).resolves.toBe(true);
  });
});

describe("BrandAccessService", () => {
  const prisma = {
    crew: { findUnique: jest.fn() },
    brandMember: { findFirst: jest.fn() },
  };
  const service = new BrandAccessService(prisma as never);

  beforeEach(() => jest.clearAllMocks());

  it("lets a global admin through without a membership row", async () => {
    prisma.crew.findUnique.mockResolvedValue({
      contact: { user_account: { system_role: { name: "Global Admin" } } },
    });

    await expect(service.assertMember(1, 4)).resolves.toBeUndefined();
    expect(prisma.brandMember.findFirst).not.toHaveBeenCalled();
  });

  it("rejects a crew member of a different brand", async () => {
    prisma.crew.findUnique.mockResolvedValue({
      contact: { user_account: { system_role: { name: "Manager" } } },
    });
    prisma.brandMember.findFirst.mockResolvedValue(null);

    await expect(service.assertMember(2, 4)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
