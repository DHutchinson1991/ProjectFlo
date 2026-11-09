import { SetMetadata } from "@nestjs/common";

export const STUDIO_PERMISSIONS = [
  "manage_brand",
  "manage_users",
  "manage_settings",
  "manage_work",
  "view_studio",
] as const;

export type StudioPermission = (typeof STUDIO_PERMISSIONS)[number];

export const PERMISSIONS_KEY = "permissions";

export const RequirePermissions = (...permissions: StudioPermission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
