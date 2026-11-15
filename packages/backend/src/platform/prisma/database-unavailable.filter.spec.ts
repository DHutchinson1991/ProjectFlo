import { ArgumentsHost, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { DatabaseUnavailableFilter, isDatabaseUnavailableError } from "./database-unavailable.filter";

function httpHost() {
  const json = jest.fn();
  const response = { headersSent: false, status: jest.fn(() => ({ json })) };
  const host = {
    getType: () => "http",
    switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({}) }),
    getArgByIndex: () => undefined,
    getArgs: () => [],
  } as unknown as ArgumentsHost;
  return { host, response, json };
}

describe("isDatabaseUnavailableError", () => {
  it("treats unreachable-server codes as an outage", () => {
    const error = new Prisma.PrismaClientKnownRequestError("Can't reach database server", {
      code: "P1001",
      clientVersion: "6",
    });
    expect(isDatabaseUnavailableError(error)).toBe(true);
    expect(isDatabaseUnavailableError(new Prisma.PrismaClientInitializationError("down", "6"))).toBe(true);
  });

  it("leaves query errors alone", () => {
    const uniqueViolation = new Prisma.PrismaClientKnownRequestError("Unique constraint", {
      code: "P2002",
      clientVersion: "6",
    });
    expect(isDatabaseUnavailableError(uniqueViolation)).toBe(false);
    expect(isDatabaseUnavailableError(new Error("boom"))).toBe(false);
  });
});

describe("DatabaseUnavailableFilter", () => {
  it("answers 503 DATABASE_UNAVAILABLE for an outage", () => {
    const { host, response, json } = httpHost();
    new DatabaseUnavailableFilter().catch(new Prisma.PrismaClientInitializationError("down", "6"), host);
    expect(response.status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 503, code: "DATABASE_UNAVAILABLE" }));
  });

  it("hands every other error to Nest's default handling", () => {
    const { host, response } = httpHost();
    const filter = new DatabaseUnavailableFilter();
    const fallback = jest
      .spyOn(Object.getPrototypeOf(DatabaseUnavailableFilter.prototype), "catch")
      .mockImplementation(() => undefined);
    const notFound = new NotFoundException();
    filter.catch(notFound, host);
    expect(fallback).toHaveBeenCalledWith(notFound, host);
    expect(response.status).not.toHaveBeenCalled();
    fallback.mockRestore();
  });
});
