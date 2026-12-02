"use client";

import React from "react";
import Box from "@mui/material/Box";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import type { SxProps, Theme } from "@mui/material/styles";

export interface StudioListSkeletonProps {
  /** Number of placeholder rows (default 7) */
  rows?: number;
  /** Show a toolbar-height strip above the rows (default true) */
  showToolbar?: boolean;
  sx?: SxProps<Theme>;
}

/**
 * Content-area placeholder shaped like StudioTable: optional toolbar strip + row bars.
 * Keep page title/actions visible; swap only the list region for this.
 */
export function StudioListSkeleton({
  rows = 7,
  showToolbar = true,
  sx,
}: StudioListSkeletonProps) {
  return (
    <Box
      sx={{ width: "100%", ...((sx as object) ?? {}) }}
      aria-busy
      aria-label="Loading list"
    >
      {showToolbar && (
        <Skeleton
          variant="rectangular"
          height={40}
          sx={{ borderRadius: 1, mb: 1.5, opacity: 0.55 }}
        />
      )}
      <Stack spacing={0.5}>
        {Array.from({ length: rows }, (_, index) => (
          <Skeleton
            key={index}
            variant="rectangular"
            height={52}
            sx={{
              borderRadius: 1,
              opacity: 0.45 + (index % 3) * 0.05,
            }}
          />
        ))}
      </Stack>
    </Box>
  );
}

export default StudioListSkeleton;
