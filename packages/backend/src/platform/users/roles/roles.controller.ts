import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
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
import { RolesService } from "./roles.service";
import { CreateRoleDto } from "./dto/create-role.dto";
import { UpdateRoleDto } from "./dto/update-role.dto";
import { RolesQueryDto } from "./dto/roles-query.dto";
import { AuditService } from "../../audit/audit.service";

function requireBrandId(brandContext?: string, queryBrandId?: number): number {
  const raw = brandContext || (queryBrandId !== undefined ? String(queryBrandId) : "");
  const brandId = Number(raw);
  if (!Number.isInteger(brandId) || brandId <= 0) {
    throw new BadRequestException("Brand is required");
  }
  return brandId;
}

@Controller("api/roles")
@UseGuards(AuthGuard("jwt"))
export class RolesController {
  constructor(
    private readonly rolesService: RolesService,
    private readonly audit: AuditService,
  ) {}

  @Post()
  @RequirePermissions("manage_users")
  async create(
    @Body(new ValidationPipe({ transform: true })) createRoleDto: CreateRoleDto,
    @Headers("x-brand-context") brandContext?: string,
    @Query(new ValidationPipe({ transform: true })) query?: RolesQueryDto,
    @Request() req?: { user?: { id: number } },
  ) {
    const brandId = requireBrandId(brandContext, query?.brandId);
    const saved = await this.rolesService.create(brandId, createRoleDto);
    await this.audit.record(req?.user?.id, "role.created", { brand_id: brandId, name: createRoleDto.name });
    return saved;
  }

  @Get()
  findAll(
    @Query(new ValidationPipe({ transform: true })) query: RolesQueryDto,
    @Headers("x-brand-context") brandContext?: string,
  ) {
    return this.rolesService.findAll(requireBrandId(brandContext, query.brandId));
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.rolesService.findOne(id);
  }

  @Patch(":id")
  @RequirePermissions("manage_users")
  async update(
    @Param("id", ParseIntPipe) id: number,
    @Body(new ValidationPipe({ transform: true })) updateRoleDto: UpdateRoleDto,
    @Headers("x-brand-context") brandContext?: string,
    @Query(new ValidationPipe({ transform: true })) query?: RolesQueryDto,
    @Request() req?: { user?: { id: number } },
  ) {
    const brandId = requireBrandId(brandContext, query?.brandId);
    const saved = await this.rolesService.update(id, brandId, updateRoleDto);
    await this.audit.record(req?.user?.id, "role.updated", { brand_id: brandId, role_id: id });
    return saved;
  }

  @Delete(":id")
  @RequirePermissions("manage_users")
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param("id", ParseIntPipe) id: number,
    @Headers("x-brand-context") brandContext?: string,
    @Query(new ValidationPipe({ transform: true })) query?: RolesQueryDto,
    @Request() req?: { user?: { id: number } },
  ) {
    const brandId = requireBrandId(brandContext, query?.brandId);
    await this.rolesService.remove(id, brandId);
    await this.audit.record(req?.user?.id, "role.deleted", { brand_id: brandId, role_id: id });
  }
}
