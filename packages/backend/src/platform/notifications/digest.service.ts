import { Injectable } from "@nestjs/common";
import { NotificationsService } from "./notifications.service";

function mondayDigest(): MethodDecorator {
  if (process.env.VERCEL) return () => undefined;
  // Loaded only outside Vercel. See AppModule for why this package is not imported there.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Cron } = require("@nestjs/schedule") as { Cron: (expression: string, options: { timeZone: string }) => MethodDecorator };
  return Cron("0 8 * * 1", { timeZone: "Europe/London" });
}

@Injectable()
export class DigestService {
  constructor(private readonly notifications: NotificationsService) {}

  @mondayDigest()
  sendMondayDigest() {
    return this.notifications.sendWeeklyDigests();
  }
}
