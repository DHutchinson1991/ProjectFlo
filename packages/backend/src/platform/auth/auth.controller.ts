import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Request,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { AuthService } from "./auth.service";
import { InviteService } from "./invite.service";
import { SignInDto } from "./dto/sign-in.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { ChangePasswordDto } from "./dto/change-password.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { AcceptInviteDto, ForgotPasswordDto, ResetPasswordDto } from "./dto/invite.dto";
import { SessionMeta } from "./session.service";

interface JwtUser {
  id: number;
  userId: number;
  accountId: number;
  sessionId: number;
  email: string;
  first_name: string;
  last_name: string;
  phone_number?: string | null;
  roles: string[];
  permissions: string[];
}

type AuthRequest = {
  user: JwtUser;
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
};

function sessionMeta(req: { headers?: Record<string, string | string[] | undefined>; ip?: string }): SessionMeta {
  const forwarded = req.headers?.["x-forwarded-for"];
  const forwardedValue = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const userAgent = req.headers?.["user-agent"];
  return {
    ip: forwardedValue?.split(",")[0]?.trim() || req.ip,
    userAgent: Array.isArray(userAgent) ? userAgent[0] : userAgent,
  };
}

@Controller("api/auth")
export class AuthController {
  constructor(
    private authService: AuthService,
    private invites: InviteService,
  ) {}

  @HttpCode(HttpStatus.OK)
  @Post("login")
  signIn(
    @Request() req: AuthRequest,
    @Body(new ValidationPipe({ transform: true })) signInDto: SignInDto,
  ) {
    return this.authService.signIn(signInDto.email, signInDto.password, sessionMeta(req));
  }

  @UseGuards(AuthGuard("jwt"))
  @Get("profile")
  getProfile(@Request() req: { user: JwtUser }) {
    return req.user;
  }

  @UseGuards(AuthGuard("jwt"))
  @Patch("profile")
  updateProfile(
    @Request() req: { user: JwtUser },
    @Body(new ValidationPipe({ transform: true })) dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(req.user.id, dto);
  }

  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard("jwt"))
  @Post("change-password")
  changePassword(
    @Request() req: { user: JwtUser },
    @Body(new ValidationPipe({ transform: true })) dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(req.user.id, dto.currentPassword, dto.newPassword);
  }

  @HttpCode(HttpStatus.OK)
  @Post("refresh")
  async refresh(@Body(new ValidationPipe({ transform: true })) dto: RefreshTokenDto) {
    return this.authService.refreshToken(dto.refresh_token);
  }

  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard("jwt"))
  @Post("logout")
  logout(@Request() req: { user: JwtUser }) {
    return this.authService.logout(req.user.sessionId, req.user.accountId);
  }

  @UseGuards(AuthGuard("jwt"))
  @Get("sessions")
  sessions(@Request() req: { user: JwtUser }) {
    return this.authService.listSessions(req.user.accountId, req.user.sessionId);
  }

  @UseGuards(AuthGuard("jwt"))
  @Delete("sessions/:id")
  revokeSession(
    @Request() req: { user: JwtUser },
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.authService.revokeSession(req.user.accountId, id);
  }

  @Get("invites/:token")
  previewInvite(@Param("token") token: string) {
    return this.invites.preview(token);
  }

  @HttpCode(HttpStatus.OK)
  @Post("invites/:token")
  acceptInvite(
    @Request() req: AuthRequest,
    @Param("token") token: string,
    @Body(new ValidationPipe({ transform: true })) dto: AcceptInviteDto,
  ) {
    return this.invites.accept(token, dto.password, sessionMeta(req));
  }

  @HttpCode(HttpStatus.OK)
  @Post("forgot-password")
  forgotPassword(@Body(new ValidationPipe({ transform: true })) dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @HttpCode(HttpStatus.OK)
  @Post("reset-password")
  resetPassword(@Body(new ValidationPipe({ transform: true })) dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.password);
  }
}
