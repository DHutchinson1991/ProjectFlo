import { BadRequestException, Injectable, NotFoundException, ConflictException } from "@nestjs/common";
import { CreateUserAccountDto } from "./dto/create-user-account.dto";
import { UpdateUserAccountDto } from "./dto/update-user-account.dto";
import { PrismaService } from "../../../platform/prisma/prisma.service";
import * as bcrypt from "bcrypt";
import { Prisma, contacts_type } from "@prisma/client";

const SALT_ROUNDS = 10;

const crewInclude = {
  contact: {
    include: {
      user_account: { include: { system_role: true } },
    },
  },
  job_role_assignments: {
    include: {
      job_role: true,
      payment_bracket: true,
    },
  },
} satisfies Prisma.CrewInclude;

type CrewRecord = Prisma.CrewGetPayload<{ include: typeof crewInclude }>;

function presentCrew(crew: CrewRecord) {
  const account = crew.contact.user_account;
  return {
    ...crew,
    role_id: account?.system_role_id ?? null,
    role: account?.system_role ?? null,
    archived_at: account?.archived_at ?? null,
  };
}

@Injectable()
export class UserAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createUserAccountDto: CreateUserAccountDto, brandId: number) {
    const { email, password, first_name, last_name, role_id } = createUserAccountDto;
    await this.assertBrandRole(role_id, brandId);

    const existingContact = await this.prisma.contacts.findUnique({
      where: { email },
    });
    if (existingContact) {
      throw new ConflictException("A contact with this email already exists.");
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    const contact = await this.prisma.contacts.create({
      data: {
        email,
        first_name,
        last_name,
        type: contacts_type.Crew,
        brand_id: brandId,
        user_account: {
          create: {
            password_hash: hashedPassword,
            system_role_id: role_id,
          },
        },
        crew: { create: {} },
      },
      include: { crew: true },
    });

    await this.prisma.brandMember.create({
      data: { crew_id: contact.crew!.id, brand_id: brandId, is_active: true },
    });

    return this.findOne(contact.crew!.id, brandId);
  }

  async findAll(brandId: number) {
    const rows = await this.prisma.crew.findMany({
      where: { brand_memberships: { some: { brand_id: brandId } } },
      include: crewInclude,
    });
    return rows.map(presentCrew);
  }

  async findOne(id: number, brandId: number) {
    await this.assertCrewInBrand(id, brandId);
    const account = await this.prisma.crew.findUnique({
      where: { id },
      include: crewInclude,
    });
    if (!account) {
      throw new NotFoundException(`User account with ID ${id} not found`);
    }
    return presentCrew(account);
  }

  async update(id: number, updateUserAccountDto: UpdateUserAccountDto, brandId: number) {
    await this.assertCrewInBrand(id, brandId);
    const { email, first_name, last_name, role_id, password } = updateUserAccountDto;
    if (role_id !== undefined) {
      await this.assertBrandRole(role_id, brandId);
    }

    const crewRecord = await this.prisma.crew.findUnique({
      where: { id },
      include: { contact: { include: { user_account: true } } },
    });
    if (!crewRecord) {
      throw new NotFoundException(`User account with ID ${id} not found`);
    }

    const userAccountUpdate: Prisma.UserAccountUpdateInput = {};
    if (password) {
      userAccountUpdate.password_hash = await bcrypt.hash(password, SALT_ROUNDS);
    }
    if (role_id !== undefined) {
      userAccountUpdate.system_role = { connect: { id: role_id } };
    }

    const contactUpdate: Prisma.contactsUpdateInput = {};
    if (email !== undefined) contactUpdate.email = email;
    if (first_name !== undefined) contactUpdate.first_name = first_name;
    if (last_name !== undefined) contactUpdate.last_name = last_name;

    const hasContactChanges = Object.keys(contactUpdate).length > 0;
    const hasAccountChanges = Object.keys(userAccountUpdate).length > 0;

    await this.prisma.$transaction(async (tx) => {
      if (hasContactChanges) {
        await tx.contacts.update({ where: { id: crewRecord.contact_id }, data: contactUpdate });
      }
      if (hasAccountChanges && crewRecord.contact.user_account) {
        await tx.userAccount.update({
          where: { id: crewRecord.contact.user_account.id },
          data: userAccountUpdate,
        });
      }
    });

    return this.findOne(id, brandId);
  }

  async archive(id: number, brandId: number) {
    const crewRecord = await this.requireAccount(id, brandId);
    const accountId = crewRecord.contact.user_account!.id;
    await this.prisma.$transaction([
      this.prisma.userAccount.update({
        where: { id: accountId },
        data: { archived_at: new Date() },
      }),
      this.prisma.brandMember.updateMany({
        where: { crew_id: id },
        data: { is_active: false },
      }),
      this.prisma.authSession.updateMany({
        where: { user_account_id: accountId, revoked_at: null },
        data: { revoked_at: new Date() },
      }),
    ]);
    return this.findOne(id, brandId);
  }

  async restore(id: number, brandId: number) {
    const crewRecord = await this.requireAccount(id, brandId);
    await this.prisma.$transaction([
      this.prisma.userAccount.update({
        where: { id: crewRecord.contact.user_account!.id },
        data: { archived_at: null },
      }),
      this.prisma.brandMember.updateMany({
        where: { crew_id: id },
        data: { is_active: true },
      }),
    ]);
    return this.findOne(id, brandId);
  }

  private async requireAccount(id: number, brandId: number) {
    await this.assertCrewInBrand(id, brandId);
    const crewRecord = await this.prisma.crew.findUnique({
      where: { id },
      include: { contact: { include: { user_account: true } } },
    });
    if (!crewRecord?.contact.user_account) {
      throw new NotFoundException(`User account with ID ${id} not found`);
    }
    return crewRecord;
  }

  private async assertCrewInBrand(id: number, brandId: number) {
    const membership = await this.prisma.brandMember.findUnique({
      where: { crew_id_brand_id: { crew_id: id, brand_id: brandId } },
      select: { id: true },
    });
    if (!membership) {
      throw new NotFoundException(`User account with ID ${id} not found`);
    }
  }

  private async assertBrandRole(roleId: number, brandId: number) {
    const role = await this.prisma.systemRole.findFirst({
      where: { id: roleId, brand_id: brandId },
      select: { id: true },
    });
    if (!role) {
      throw new BadRequestException("Choose a role from this brand");
    }
  }
}
