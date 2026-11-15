import { ArgumentsHost, Catch, HttpStatus, Logger } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import { Prisma } from "@prisma/client";

/** Prisma codes that mean the database could not be reached, not that the query was wrong. */
const UNREACHABLE_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);

export const DATABASE_UNAVAILABLE = "DATABASE_UNAVAILABLE";

export function isDatabaseUnavailableError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) return true;
  if (error instanceof Prisma.PrismaClientRustPanicError) return true;
  if (error instanceof Prisma.PrismaClientKnownRequestError) return UNREACHABLE_CODES.has(error.code);
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && UNREACHABLE_CODES.has(code);
}

/** A database outage is a 503 the client can retry, never a 401 or an anonymous 500. */
@Catch()
export class DatabaseUnavailableFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(DatabaseUnavailableFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    if (!isDatabaseUnavailableError(exception) || host.getType() !== "http") {
      return super.catch(exception, host);
    }
    const response = host.switchToHttp().getResponse<{
      headersSent?: boolean;
      status: (code: number) => { json: (body: unknown) => void };
    }>();
    if (response.headersSent) return;
    const request = host.switchToHttp().getRequest<{ method?: string; url?: string }>();
    const error = exception as { name?: string; code?: string; message?: string };
    const reason = String(error?.message ?? "").split("\n").map((line) => line.trim()).filter(Boolean).pop() ?? "";
    this.logger.warn(
      `${request?.method ?? "?"} ${String(request?.url ?? "").split("?")[0]} → 503 ` +
        `(${error?.name ?? "Error"}${error?.code ? ` ${error.code}` : ""}: ${reason.slice(0, 200)})`,
    );
    response.status(HttpStatus.SERVICE_UNAVAILABLE).json({
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      error: "Service Unavailable",
      code: DATABASE_UNAVAILABLE,
      message: "The database is unavailable. Try again in a moment.",
    });
  }
}
