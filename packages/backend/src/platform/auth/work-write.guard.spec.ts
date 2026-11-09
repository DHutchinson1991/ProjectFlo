import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { WorkWriteGuard, writeNeedsManageWork } from "./work-write.guard";

describe("writeNeedsManageWork", () => {
  it("leaves reads and the routes that already check their own permission", () => {
    expect(writeNeedsManageWork("GET", "/api/inquiries/4")).toBe(false);
    expect(writeNeedsManageWork("POST", "/api/auth/forgot-password")).toBe(false);
    expect(writeNeedsManageWork("POST", "/api/notifications/read-all")).toBe(false);
    expect(writeNeedsManageWork("PATCH", "/api/brands/2/settings/welcome")).toBe(false);
    expect(writeNeedsManageWork("POST", "/api/proposals/share/token")).toBe(false);
    expect(writeNeedsManageWork("PATCH", "/api/user-accounts/3")).toBe(false);
    expect(writeNeedsManageWork("DELETE", "/api/roles/1")).toBe(false);
  });

  it("requires manage_work for a change to the wedding, the package, or the money", () => {
    expect(writeNeedsManageWork("PATCH", "/api/inquiries/4")).toBe(true);
    expect(writeNeedsManageWork("POST", "/api/packages")).toBe(true);
    expect(writeNeedsManageWork("POST", "/api/inquiries/4/invoices")).toBe(true);
  });
});

describe("WorkWriteGuard", () => {
  const jwtService = { verifyAsync: jest.fn() };
  const sessions = { assertActive: jest.fn() };
  const prisma = { crew: { findUnique: jest.fn() } };
  const guard = new WorkWriteGuard(jwtService as never, prisma as never, sessions as never);

  beforeEach(() => jest.clearAllMocks());

  function context(req: Record<string, unknown>) {
    return { switchToHttp: () => ({ getRequest: () => req }) } as never;
  }

  it("lets a read through without a token", async () => {
    await expect(guard.canActivate(context({ method: "GET", path: "/api/inquiries/4" }))).resolves.toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it("refuses a member who can only view the studio", async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 9, sid: 1 });
    prisma.crew.findUnique.mockResolvedValue({
      contact: {
        user_account: {
          archived_at: null,
          invite_pending: false,
          system_role: {
            name: "Member",
            role_permissions: [{ permission: { action_name: "view_studio" } }],
          },
        },
      },
    });

    await expect(guard.canActivate(context({
      method: "PATCH",
      path: "/api/inquiries/4",
      headers: { authorization: "Bearer token" },
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("allows someone who can change the work", async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 9, sid: 1 });
    prisma.crew.findUnique.mockResolvedValue({
      contact: {
        user_account: {
          archived_at: null,
          invite_pending: false,
          system_role: {
            name: "Admin",
            role_permissions: [{ permission: { action_name: "manage_work" } }],
          },
        },
      },
    });

    await expect(guard.canActivate(context({
      method: "POST",
      path: "/api/packages",
      headers: { authorization: "Bearer token" },
    }))).resolves.toBe(true);
  });

  it("refuses a write with no session", async () => {
    await expect(guard.canActivate(context({
      method: "POST",
      path: "/api/inquiries",
    }))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
