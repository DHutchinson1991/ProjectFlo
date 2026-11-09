import { BadRequestException, Controller, Get, Request, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { BrandId } from "../auth/decorators/brand-id.decorator";
import { StudioSummaryService } from "./studio-summary.service";

@Controller("api/studio")
@UseGuards(AuthGuard("jwt"))
export class StudioSummaryController {
  constructor(private readonly summary: StudioSummaryService) {}

  @Get("summary")
  getSummary(@BrandId() brandId: number | undefined, @Request() req: { user: { id: number } }) {
    if (!brandId) {
      throw new BadRequestException("Brand is required");
    }
    return this.summary.getSummary(brandId, req.user.id);
  }
}
