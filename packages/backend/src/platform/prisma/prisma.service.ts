import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

const TRANSIENT_CODES = new Set(["P1001", "P1017", "P2024"]);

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

  async onModuleInit() {
    for (let attempt = 1; attempt <= 8; attempt++) {
      try {
        await this.$connect();
        return;
      } catch (error) {
        this.logger.warn(`Prisma connect attempt ${attempt}/8 failed`);
        if (attempt === 8) throw error;
        await new Promise((resolve) => setTimeout(resolve, 750 * attempt));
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
