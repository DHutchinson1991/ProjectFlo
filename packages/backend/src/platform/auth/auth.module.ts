// packages/backend/src/platform/auth/auth.module.ts
import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { PrismaModule } from "../../platform/prisma/prisma.module";
import { PassportModule } from "@nestjs/passport";
import { JwtModule } from "@nestjs/jwt";
import { JwtStrategy } from "./jwt.strategy";
import { BrandAccessService } from "./brand-access.service";
import { BrandMemberGuard } from "./brand-member.guard";
import { MailService } from "./mail.service";
import { SessionService } from "./session.service";
import { InviteService } from "./invite.service";
import { PermissionsGuard } from "./guards/permissions.guard";
import { WorkWriteGuard } from "./work-write.guard";

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>("JWT_SECRET"),
        signOptions: { expiresIn: "60m" }, // Token expires in 60 minutes
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    BrandAccessService,
    MailService,
    SessionService,
    InviteService,
    { provide: APP_GUARD, useClass: BrandMemberGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: WorkWriteGuard },
  ],
  exports: [BrandAccessService, InviteService, MailService],
})
export class AuthModule { }
