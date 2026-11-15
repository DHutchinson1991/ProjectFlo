import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

const TRANSIENT_CODES = new Set(["P1001", "P1017", "P2024"]);
const MAX_RECONNECT_DELAY_MS = 10000;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private recoverPromise: Promise<void> | null = null;

  constructor() {
    super();
    // Prisma 6 still supports $use at runtime; recover from local prisma-dev TCP drops.
    (this as unknown as { $use: (fn: (params: unknown, next: (params: unknown) => Promise<unknown>) => Promise<unknown>) => void }).$use(
      async (params, next) => {
        try {
          return await next(params);
        } catch (error) {
          const code = (error as { code?: string } | undefined)?.code;
          const message = error instanceof Error ? error.message : String(error ?? '');
          const preparedStmtClash = message.includes('prepared statement') && message.includes('already exists');
          if ((!code || !TRANSIENT_CODES.has(code)) && !preparedStmtClash) throw error;
          this.logger.warn(`Prisma ${code || 'prepared-statement'} — recovering and retrying`);
          await this.recoverConnection(preparedStmtClash ? 'prepared' : 'drop');
          return next(params);
        }
      },
    );
  }

  /**
   * A slow or restarting local database must neither kill the API nor hold :3002 closed:
   * `nest --watch` only respawns on a file change, and a closed port shows in the browser as
   * "Failed to fetch". The API listens at once and answers 503 until the database is back.
   */
  async onModuleInit() {
    try {
      await this.$connect();
    } catch {
      this.logger.error('Database unreachable at startup. API is listening; database requests return 503 until it recovers.');
      void this.connectInBackground();
    }
  }

  private async connectInBackground() {
    for (let attempt = 1; ; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(1000 * attempt, MAX_RECONNECT_DELAY_MS)));
      try {
        await this.$connect();
        this.logger.log(`Database connected after ${attempt} background attempt(s).`);
        return;
      } catch {
        this.logger.warn(`Prisma background connect attempt ${attempt} failed`);
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  private async recoverConnection(kind: 'prepared' | 'drop') {
    if (kind === 'prepared') {
      await this.$executeRawUnsafe('DEALLOCATE ALL').catch(() => undefined);
      return;
    }
    if (!this.recoverPromise) {
      this.recoverPromise = (async () => {
        await this.$disconnect().catch(() => undefined);
        await this.$connect();
      })().finally(() => {
        this.recoverPromise = null;
      });
    }
    return this.recoverPromise;
  }
}
