import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { RequirePermissions } from "../../auth/permissions";
import { UserAccountsService } from "./user-accounts.service";
import { CreateUserAccountDto } from "./dto/create-user-account.dto";
import { UpdateUserAccountDto } from "./dto/update-user-account.dto";
import { UserAccountsQueryDto } from "./dto/user-accounts-query.dto";
import { AuditService } from "../../audit/audit.service";

function requireBrandId(brandContext?: string, queryBrandId?: number): number {
  const raw = brandContext || (queryBrandId !== undefined ? String(queryBrandId) : "");
  const brandId = Number(raw);
  if (!Number.isInteger(brandId) || brandId <= 0) {
    throw new BadRequestException("Brand is required");
  }
  return brandId;
}

@Controller("api/user-accounts")
@UseGuards(AuthGuard("jwt"))
export class UserAccountsController {
  constructor(
    private readonly userAccountsService: UserAccountsService,
    private readonly audit: AuditService,
  ) {}

  @Post()
  @RequirePermissions("manage_users")
  create(
    @Body(new ValidationPipe({ transform: true })) createUserAccountDto: CreateUserAccountDto,
    @Headers("x-brand-context") brandContext?: string,
    @Query(new ValidationPipe({ transform: true })) query?: UserAccountsQueryDto,
  ) {
    return this.userAccountsService.create(createUserAccountDto, requireBrandId(brandContext, query?.brandId));
  }

  @Get()
  findAll(
    @Query(new ValidationPipe({ transform: true })) query: UserAccountsQueryDto,
    @Headers("x-brand-context") brandContext?: string,
  ) {
    return this.userAccountsService.findAll(requireBrandId(brandContext, query.brandId));
  }

  @Get(":id")
  findOne(
    @Param("id", ParseIntPipe) id: number,
    @Query(new ValidationPipe({ transform: true })) query: UserAccountsQueryDto,
    @Headers("x-brand-context") brandContext?: string,
  ) {
    return this.userAccountsService.findOne(id, requireBrandId(brandContext, query.brandId));
  }

  @Patch(":id")
  @RequirePermissions("manage_users")
  async update(
    @Param("id", ParseIntPipe) id: number,
    @Body(new ValidationPipe({ transform: true })) updateUserAccountDto: UpdateUserAccountDto,
    @Headers("x-brand-context") brandContext?: string,
    @Query(new ValidationPipe({ transform: true })) query?: UserAccountsQueryDto,
    @Request() req?: { user?: { id: number } },
  ) {
    const brandId = requireBrandId(brandContext, query?.brandId);
    const saved = await this.userAccountsService.update(id, updateUserAccountDto, brandId);
    await this.audit.record(req?.user?.id, "membership.updated", { brand_id: brandId, crew_id: id });
    return saved;
  }

  @Delete(":id")
  @RequirePermissions("manage_users")
  async archive(
    @Param("id", ParseIntPipe) id: number,
    @Headers("x-brand-context") brandContext?: string,
    @Query(new ValidationPipe({ transform: true })) query?: UserAccountsQueryDto,
    @Request() req?: { user?: { id: number } },
  ) {
    const brandId = requireBrandId(brandContext, query?.brandId);
    const saved = await this.userAccountsService.archive(id, brandId);
    await this.audit.record(req?.user?.id, "membership.archived", { brand_id: brandId, crew_id: id });
    return saved;
  }

  @Post(":id/restore")
  @RequirePermissions("manage_users")
  async restore(
    @Param("id", ParseIntPipe) id: number,
    @Headers("x-brand-context") brandContext?: string,
    @Query(new ValidationPipe({ transform: true })) query?: UserAccountsQueryDto,
    @Request() req?: { user?: { id: number } },
  ) {
    const brandId = requireBrandId(brandContext, query?.brandId);
    const saved = await this.userAccountsService.restore(id, brandId);
    await this.audit.record(req?.user?.id, "membership.restored", { brand_id: brandId, crew_id: id });
    return saved;
  }
}
