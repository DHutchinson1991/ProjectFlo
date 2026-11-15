import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { AppService } from "./app.service";
import { PrismaService } from "./platform/prisma/prisma.service";
import { DATABASE_UNAVAILABLE } from "./platform/prisma/database-unavailable.filter";

const HEALTH_QUERY_TIMEOUT_MS = 5000;

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /** Readiness for `pnpm dev` and agents: 200 only when this process can run SQL. */
  @Get("api/health")
  async health() {
    let timer: NodeJS.Timeout | undefined;
    try {
      // The datasource disables socket timeouts, so a wedged database would hang this forever.
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("health query timed out")), HEALTH_QUERY_TIMEOUT_MS);
        }),
      ]);
    } catch {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: "Service Unavailable",
        code: DATABASE_UNAVAILABLE,
        message: "The database is unavailable. Try again in a moment.",
      });
    } finally {
      clearTimeout(timer);
    }
    return { status: "ok", database: "up", pid: process.pid };
  }
}
