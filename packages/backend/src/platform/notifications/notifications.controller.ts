import { Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Request, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { NotificationsService } from "./notifications.service";

@Controller("api/notifications")
@UseGuards(AuthGuard("jwt"))
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  async list(@Request() req: { user: { id: number } }) {
    const [items, unreadCount] = await Promise.all([
      this.notifications.list(req.user.id),
      this.notifications.unreadCount(req.user.id),
    ]);
    return { unreadCount, items };
  }

  @Post("read-all")
  @HttpCode(HttpStatus.OK)
  markAll(@Request() req: { user: { id: number } }) {
    return this.notifications.markAllRead(req.user.id);
  }

  @Post(":id/read")
  @HttpCode(HttpStatus.OK)
  markOne(
    @Request() req: { user: { id: number } },
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifications.markRead(req.user.id, id);
  }
}
