import { UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { JwtStrategy } from "./jwt.strategy";
import { SessionService } from "./session.service";

function strategy(assertActive: jest.Mock, findUnique: jest.Mock = jest.fn()) {
  const config = { get: () => "test-secret" } as unknown as ConfigService;
  const prisma = { crew: { findUnique } } as unknown as PrismaService;
  const sessions = { assertActive } as unknown as SessionService;
  return new JwtStrategy(config, prisma, sessions);
}

const payload = { sub: 7, email: "a@b.c", role: "Global Admin", sid: 11 };

describe("JwtStrategy.validate", () => {
  it("rejects a revoked or expired session as unauthenticated", async () => {
    const assertActive = jest.fn().mockRejectedValue(new UnauthorizedException("Session ended"));
    await expect(strategy(assertActive).validate(payload)).resolves.toBeNull();
  });

  it("does not turn a database outage into a logout", async () => {
    const outage = new Prisma.PrismaClientKnownRequestError("Can't reach database server", {
      code: "P1001",
      clientVersion: "6",
    });
    const assertActive = jest.fn().mockRejectedValue(outage);
    await expect(strategy(assertActive).validate(payload)).rejects.toBe(outage);
  });
});
