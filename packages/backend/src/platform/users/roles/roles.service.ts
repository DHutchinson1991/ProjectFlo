import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../../platform/prisma/prisma.service";
import { STUDIO_PERMISSIONS, StudioPermission } from "../../auth/permissions";
import { CreateRoleDto } from "./dto/create-role.dto";
import { UpdateRoleDto } from "./dto/update-role.dto";

const roleInclude = {
  role_permissions: { include: { permission: true } },
} satisfies Prisma.SystemRoleInclude;

function presentRole(role: Prisma.SystemRoleGetPayload<{ include: typeof roleInclude }>) {
  return {
    id: role.id,
    name: role.name,
    description: role.description,
    brand_id: role.brand_id,
    permissions: role.role_permissions.map((row) => row.permission.action_name),
  };
}

@Injectable()
export class RolesService {
  constructor(private prisma: PrismaService) {}

  async create(brandId: number, createRoleDto: CreateRoleDto) {
    const name = createRoleDto.name.trim();
    await this.assertNameAvailable(brandId, name);
    const permissionIds = await this.permissionIds(createRoleDto.permissions ?? []);
    const role = await this.prisma.systemRole.create({
      data: {
        name,
        description: createRoleDto.description,
        brand_id: brandId,
        role_permissions: {
          create: permissionIds.map((permission_id) => ({ permission_id })),
        },
      },
      include: roleInclude,
    });
    return presentRole(role);
  }

  async findAll(brandId: number) {
    const roles = await this.prisma.systemRole.findMany({
      where: { brand_id: brandId },
      include: roleInclude,
      orderBy: { name: "asc" },
    });
    return roles.map(presentRole);
  }

  async findOne(id: number) {
    const role = await this.prisma.systemRole.findUnique({ where: { id }, include: roleInclude });
    if (!role) {
      throw new NotFoundException(`Role with ID ${id} not found`);
    }
    return presentRole(role);
  }

  async update(id: number, brandId: number, updateRoleDto: UpdateRoleDto) {
    const current = await this.prisma.systemRole.findUnique({ where: { id } });
    if (!current || current.brand_id !== brandId) {
      throw new NotFoundException(`Role with ID ${id} not found for update.`);
    }

    if (updateRoleDto.name && updateRoleDto.name.trim() !== current.name) {
      await this.assertNameAvailable(brandId, updateRoleDto.name.trim(), id);
    }

    const role = await this.prisma.systemRole.update({
      where: { id },
      data: {
        name: updateRoleDto.name?.trim(),
        description: updateRoleDto.description,
      },
      include: roleInclude,
    });

    if (updateRoleDto.permissions) {
      const permissionIds = await this.permissionIds(updateRoleDto.permissions);
      await this.prisma.role_permissions.deleteMany({ where: { role_id: id } });
      if (permissionIds.length) {
        await this.prisma.role_permissions.createMany({
          data: permissionIds.map((permission_id) => ({ role_id: id, permission_id })),
        });
      }
      return this.findOne(id);
    }

    return presentRole(role);
  }

  async remove(id: number, brandId: number) {
    const current = await this.prisma.systemRole.findUnique({ where: { id } });
    if (!current || current.brand_id !== brandId) {
      throw new NotFoundException(`Role with ID ${id} not found for deletion.`);
    }
    const assigned = await this.prisma.userAccount.count({ where: { system_role_id: id } });
    if (assigned > 0) {
      throw new ConflictException("That role is still assigned");
    }
    await this.prisma.systemRole.delete({ where: { id } });
  }

  private async assertNameAvailable(brandId: number, name: string, exceptId?: number) {
    const existing = await this.prisma.systemRole.findFirst({
      where: { brand_id: brandId, name, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException("A role with that name already exists");
    }
    if (name === "Global Admin") {
      throw new BadRequestException("That role name is reserved");
    }
  }

  private async permissionIds(names: string[]) {
    const unique = [...new Set(names)];
    const unknown = unique.filter((name) => !STUDIO_PERMISSIONS.includes(name as StudioPermission));
    if (unknown.length) {
      throw new BadRequestException("Unknown permission");
    }
    if (!unique.length) return [];
    const rows = await this.prisma.permissions.findMany({
      where: { action_name: { in: unique } },
    });
    if (rows.length !== unique.length) {
      throw new BadRequestException("Unknown permission");
    }
    return rows.map((row) => row.id);
  }
}
