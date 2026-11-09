import { BadRequestException, ConflictException } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { AuthService } from "./auth.service";

describe("AuthService profile and password", () => {
  const prisma = {
    crew: { findUnique: jest.fn() },
    userAccount: { update: jest.fn() },
    contacts: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    authToken: { create: jest.fn() },
  };
  const jwtService = { signAsync: jest.fn(), verifyAsync: jest.fn() };
  const sessions = { revokeAll: jest.fn() };
  const mail = { send: jest.fn() };
  const service = new AuthService(
    prisma as never,
    jwtService as never,
    sessions as never,
    mail as never,
    { get: jest.fn().mockReturnValue("http://localhost:3001") } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("rejects a wrong current password and leaves the hash unchanged", async () => {
    prisma.crew.findUnique.mockResolvedValue({
      contact: { user_account: { id: 4, password_hash: await bcrypt.hash("old-password", 4) } },
    });

    await expect(service.changePassword(9, "nope", "new-password")).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.userAccount.update).not.toHaveBeenCalled();
  });

  it("stores a new hash and revokes every session", async () => {
    prisma.crew.findUnique.mockResolvedValue({
      contact: { user_account: { id: 4, password_hash: await bcrypt.hash("old-password", 4) } },
    });
    prisma.userAccount.update.mockResolvedValue({});

    await expect(service.changePassword(9, "old-password", "new-password")).resolves.toEqual({ updated: true });
    expect(prisma.userAccount.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: { password_hash: expect.any(String) },
    });
    expect(sessions.revokeAll).toHaveBeenCalledWith(4);
    expect(jwtService.signAsync).not.toHaveBeenCalled();
    const nextHash = prisma.userAccount.update.mock.calls[0][0].data.password_hash as string;
    await expect(bcrypt.compare("new-password", nextHash)).resolves.toBe(true);
  });

  it("rejects an email that belongs to someone else", async () => {
    prisma.crew.findUnique.mockResolvedValue({
      id: 9,
      contact_id: 3,
      contact: { id: 3, email: "old@example.com", user_account: { system_role: { name: "Manager" } } },
    });
    prisma.contacts.findFirst.mockResolvedValue({ id: 8 });

    await expect(service.updateProfile(9, { email: "taken@example.com" })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.contacts.update).not.toHaveBeenCalled();
  });

  it("saves the contact and returns the name the header reads", async () => {
    prisma.crew.findUnique.mockResolvedValue({
      id: 9,
      contact_id: 3,
      contact: {
        id: 3,
        email: "old@example.com",
        first_name: "Old",
        last_name: "Name",
        phone_number: null,
        user_account: { system_role: { name: "Manager" } },
      },
    });
    prisma.contacts.findFirst.mockResolvedValue(null);
    prisma.contacts.update.mockResolvedValue({
      email: "new@example.com",
      first_name: "New",
      last_name: "Name",
      phone_number: "07000",
    });

    await expect(service.updateProfile(9, {
      first_name: "New",
      email: "new@example.com",
      phone_number: "07000",
    })).resolves.toMatchObject({
      id: 9,
      first_name: "New",
      email: "new@example.com",
      phone_number: "07000",
      roles: ["Manager"],
    });
  });

  it("returns the reset link when mail is not delivered", async () => {
    prisma.contacts.findUnique.mockResolvedValue({
      email: "owner@example.com",
      user_account: { id: 4, archived_at: null, invite_pending: false },
    });
    prisma.authToken.create.mockResolvedValue({});
    mail.send.mockResolvedValue({ delivered: false });

    const result = await service.forgotPassword("owner@example.com");

    expect(result.sent).toBe(true);
    expect(result.resetUrl).toMatch(/^http:\/\/localhost:3001\/reset-password\//);
    expect(prisma.authToken.create).toHaveBeenCalled();
  });

  it("hides the reset link when mail is delivered", async () => {
    prisma.contacts.findUnique.mockResolvedValue({
      email: "owner@example.com",
      user_account: { id: 4, archived_at: null, invite_pending: false },
    });
    prisma.authToken.create.mockResolvedValue({});
    mail.send.mockResolvedValue({ delivered: true });

    await expect(service.forgotPassword("owner@example.com")).resolves.toEqual({ sent: true });
  });

  it("does not reveal a missing account", async () => {
    prisma.contacts.findUnique.mockResolvedValue(null);

    await expect(service.forgotPassword("missing@example.com")).resolves.toEqual({ sent: true });
    expect(prisma.authToken.create).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });
});
