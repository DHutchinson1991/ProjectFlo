import { Injectable } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { NotificationsService } from "./notifications.service";

@Injectable()
export class DigestService {
  constructor(private readonly notifications: NotificationsService) {}

  @Cron("0 8 * * 1", { timeZone: "Europe/London" })
  sendMondayDigest() {
    return this.notifications.sendWeeklyDigests();
  }
}
