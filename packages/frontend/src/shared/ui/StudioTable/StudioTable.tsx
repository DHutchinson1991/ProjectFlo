"use client";

import React from "react";
import {
  Box,
  Typography,
  type SxProps,
  type Theme,
} from "@mui/material";
import { alpha } from "@mui/material/styles";

/* ── Types ─────────────────────────────────────────────────── */

export type StudioColumnMobileRole = "primary" | "status" | "meta" | "actions";

export interface StudioColumn<T> {
  /** Unique key for the column */
  key: string;
  /** Header label */
  label: string;
  /** Flex width (default 1) */
  flex?: number;
  /** Fixed width in px (overrides flex) */
  width?: number;
  /** Text alignment */
  align?: "left" | "center" | "right";
  /** Optional icon shown before the header label */
  headerIcon?: React.ReactNode;
  /** Render cell content */
  render: (row: T, index: number) => React.ReactNode;
  /**
   * Hide this column in the mobile stacked card layout.
   * Useful for redundant fields already shown in the primary column.
   */
  hideOnMobile?: boolean;
  /**
   * Role in the mobile card layout. Defaults:
   * - first visible column → primary
   * - key `actions` → actions
   * - status / phase / pipeline keys → status
   * - else → meta
   */
  mobileRole?: StudioColumnMobileRole;
  /**
   * Quiet field label on mobile meta rows (never ALL-CAPS).
   * Default: no label (value alone). Pass true for sentence-case
   * column label, or a string for a custom quiet label.
   */
  mobileLabel?: boolean | string;
}

export interface StudioTableProps<T> {
  columns: StudioColumn<T>[];
  rows: T[];
  /** Unique key extractor */
  getRowKey: (row: T, index: number) => string | number;
  /** Row click handler */
  onRowClick?: (row: T, index: number) => void;
  /** Row hover handler — called with row on enter, null on leave */
  onRowHover?: (row: T | null, index: number) => void;
  /** Section colour — tints header icons and hover accent. Use sectionColors from tokens. */
  sectionColor?: string;
  /** Override the left accent bar colour per row */
  getRowAccentColor?: (row: T) => string;
  /** Extra sx on the root container */
  sx?: SxProps<Theme>;
  /** Shown when rows is empty */
  emptyMessage?: string;
}

/* ── Styling constants ─────────────────────────────────────── */

const DEFAULT_SECTION = "#94a3b8";

const labelSx = {
  fontWeight: 800,
  fontSize: "0.625rem",
  letterSpacing: "0.12em",
  textTransform: "uppercase" as const,
  color: "rgba(255,255,255,0.3)",
  whiteSpace: "nowrap" as const,
  userSelect: "none" as const,
};

const STATUS_KEY_RE =
  /^(status|phase|pipeline_stage|condition|availability_status)$/i;

function resolveMobileRole<T>(
  col: StudioColumn<T>,
  indexAmongVisible: number,
): StudioColumnMobileRole {
  if (col.mobileRole) return col.mobileRole;
  if (col.key === "actions") return "actions";
  if (STATUS_KEY_RE.test(col.key)) return "status";
  if (indexAmongVisible === 0) return "primary";
  return "meta";
}

function resolveMetaLabel<T>(col: StudioColumn<T>): string | null {
  if (col.mobileLabel === false || col.mobileLabel == null) return null;
  if (typeof col.mobileLabel === "string") {
    const custom = col.mobileLabel.trim();
    return custom.length > 0 ? custom : null;
  }
  const base = col.label?.trim();
  if (!base) return null;
  // Sentence case — drop ALL-CAPS table-header noise on mobile.
  return base.charAt(0).toUpperCase() + base.slice(1).toLowerCase();
}

const primaryMobileSx = {
  minWidth: 0,
  flex: 1,
  "& .MuiTypography-subtitle2, & .MuiTypography-body2:first-of-type": {
    color: "rgba(255,255,255,0.92)",
    fontWeight: 600,
    lineHeight: 1.35,
  },
  // Secondary lines under the name: quieter + truncated (long emails).
  "& .MuiTypography-caption, & .MuiTypography-body2:not(:first-of-type)": {
    color: "rgba(255,255,255,0.42)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: "100%",
    display: "block",
  },
  "& .MuiBox-root": {
    minWidth: 0,
    maxWidth: "100%",
  },
  "& .MuiBox-root .MuiTypography-caption, & .MuiBox-root .MuiTypography-body2": {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  "& .MuiChip-root": {
    height: 22,
    fontSize: "0.65rem",
    flexShrink: 0,
  },
} as const;

const metaValueSx = {
  minWidth: 0,
  flex: 1,
  color: "rgba(255,255,255,0.55)",
  "& .MuiTypography-root": {
    color: "inherit",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: "100%",
  },
  "& a, & .MuiLink-root": {
    color: "primary.main",
    fontWeight: 500,
  },
} as const;

const metaLabelSx = {
  fontSize: "0.625rem",
  fontWeight: 500,
  letterSpacing: "0.02em",
  color: "rgba(255,255,255,0.28)",
  lineHeight: 1.2,
  flexShrink: 0,
  whiteSpace: "nowrap" as const,
} as const;

const actionsMobileSx = {
  display: "flex",
  justifyContent: "flex-end",
  alignItems: "flex-start",
  flexShrink: 0,
  gap: 0.15,
  ml: 0.25,
  "& .MuiIconButton-root": {
    width: 32,
    height: 32,
  },
  "& > .MuiBox-root": {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 0.15,
  },
} as const;

/* ── Component ─────────────────────────────────────────────── */

export function StudioTable<T>({
  columns,
  rows,
  getRowKey,
  onRowClick,
  onRowHover,
  sectionColor = DEFAULT_SECTION,
  getRowAccentColor,
  sx: rootSx,
  emptyMessage = "No items yet",
}: StudioTableProps<T>) {
  const gridCols = columns
    .map((c) => (c.width ? `${c.width}px` : `${c.flex ?? 1}fr`))
    .join(" ");

  const mobileColumns = columns.filter((c) => !c.hideOnMobile);
  const roleBuckets = mobileColumns.reduce(
    (acc, col, idx) => {
      const role = resolveMobileRole(col, idx);
      acc[role].push(col);
      return acc;
    },
    {
      primary: [] as StudioColumn<T>[],
      status: [] as StudioColumn<T>[],
      meta: [] as StudioColumn<T>[],
      actions: [] as StudioColumn<T>[],
    },
  );

  // If no explicit primary (e.g. first col marked status), fall back to first meta/status.
  const primaryCol =
    roleBuckets.primary[0] ??
    roleBuckets.meta[0] ??
    roleBuckets.status[0] ??
    null;
  const statusCols = roleBuckets.status.filter((c) => c !== primaryCol);
  const metaCols = roleBuckets.meta.filter((c) => c !== primaryCol);
  const actionsCol = roleBuckets.actions[0] ?? null;

  const emptyState = (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 100,
      }}
    >
      <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.25)" }}>
        {emptyMessage}
      </Typography>
    </Box>
  );

  return (
    <Box
      sx={{
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 2.5,
        overflow: "hidden",
        bgcolor: "rgba(255,255,255,0.01)",
        ...rootSx,
      }}
    >
      {/* ── Mobile: stacked cards (below md) ──────────────── */}
      <Box sx={{ display: { xs: "block", md: "none" } }}>
        {rows.length === 0
          ? emptyState
          : rows.map((row, idx) => {
              const accentColor = getRowAccentColor
                ? getRowAccentColor(row)
                : sectionColor;
              const hasMeta = metaCols.length > 0;

              return (
                <Box
                  key={getRowKey(row, idx)}
                  onClick={onRowClick ? () => onRowClick(row, idx) : undefined}
                  onMouseEnter={
                    onRowHover ? () => onRowHover(row, idx) : undefined
                  }
                  onMouseLeave={
                    onRowHover ? () => onRowHover(null, idx) : undefined
                  }
                  sx={{
                    px: { xs: 1.1, sm: 1.35 },
                    py: 0.85,
                    borderBottom: "1px solid rgba(255,255,255,0.06)",
                    borderLeft: `3px solid ${accentColor}`,
                    cursor: onRowClick ? "pointer" : "default",
                    transition: "background-color 0.12s",
                    "&:active": {
                      bgcolor: onRowClick
                        ? `${accentColor}18`
                        : "rgba(255,255,255,0.028)",
                    },
                    "&:last-child": { borderBottom: "none" },
                  }}
                >
                  {/* Header: name + status + actions (one tight row) */}
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: "space-between",
                      gap: 0.75,
                      minWidth: 0,
                      mb: hasMeta ? 0.4 : 0,
                    }}
                  >
                    {primaryCol ? (
                      <Box sx={primaryMobileSx}>
                        {primaryCol.render(row, idx)}
                      </Box>
                    ) : null}

                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 0.5,
                        flexShrink: 0,
                        maxWidth: "48%",
                      }}
                    >
                      {statusCols.length > 0 ? (
                        <Box
                          sx={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "flex-end",
                            gap: 0.3,
                            minWidth: 0,
                            "& .MuiChip-root": {
                              height: 22,
                              fontSize: "0.65rem",
                              maxWidth: "100%",
                            },
                          }}
                        >
                          {statusCols.map((col) => {
                            const content = col.render(row, idx);
                            if (content == null || content === false) return null;
                            return <Box key={col.key}>{content}</Box>;
                          })}
                        </Box>
                      ) : null}

                      {actionsCol ? (
                        <Box
                          sx={actionsMobileSx}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {actionsCol.render(row, idx)}
                        </Box>
                      ) : null}
                    </Box>
                  </Box>

                  {/* Secondary meta — quiet inline labels, denser grid */}
                  {hasMeta ? (
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns:
                          metaCols.length > 1
                            ? "minmax(0, 1fr) minmax(0, 1fr)"
                            : "minmax(0, 1fr)",
                        columnGap: 1,
                        rowGap: 0.3,
                        minWidth: 0,
                      }}
                    >
                      {metaCols.map((col) => {
                        const quietLabel = resolveMetaLabel(col);
                        return (
                          <Box
                            key={col.key}
                            sx={{
                              minWidth: 0,
                              display: "flex",
                              alignItems: "baseline",
                              gap: 0.6,
                            }}
                          >
                            {quietLabel ? (
                              <Typography component="span" sx={metaLabelSx}>
                                {quietLabel}
                              </Typography>
                            ) : null}
                            <Box sx={metaValueSx}>{col.render(row, idx)}</Box>
                          </Box>
                        );
                      })}
                    </Box>
                  ) : null}
                </Box>
              );
            })}
      </Box>

      {/* ── Desktop: grid table (md+) ─────────────────────── */}
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        {/* Header */}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: gridCols,
            alignItems: "center",
            bgcolor: "rgba(255,255,255,0.015)",
            borderBottom: "1px solid rgba(255,255,255,0.07)",
            borderLeft: `3px solid ${alpha(sectionColor, 0.4)}`,
            px: 1.5,
          }}
        >
          {columns.map((col) => (
            <Typography
              key={col.key}
              sx={{
                ...labelSx,
                px: 1.5,
                py: 1,
                textAlign: col.align ?? "left",
              }}
            >
              {col.label}
            </Typography>
          ))}
        </Box>

        {/* Body */}
        {rows.length === 0
          ? emptyState
          : rows.map((row, idx) => {
              const accentColor = getRowAccentColor
                ? getRowAccentColor(row)
                : sectionColor;
              return (
                <Box
                  key={getRowKey(row, idx)}
                  onClick={onRowClick ? () => onRowClick(row, idx) : undefined}
                  onMouseEnter={
                    onRowHover ? () => onRowHover(row, idx) : undefined
                  }
                  onMouseLeave={
                    onRowHover ? () => onRowHover(null, idx) : undefined
                  }
                  sx={{
                    display: "grid",
                    gridTemplateColumns: gridCols,
                    alignItems: "center",
                    minHeight: 48,
                    px: 1.5,
                    borderBottom: "1px solid rgba(255,255,255,0.04)",
                    borderLeft: `3px solid ${accentColor}`,
                    cursor: onRowClick ? "pointer" : "default",
                    transition: "background-color 0.12s",
                    "&:hover": {
                      bgcolor: onRowClick
                        ? `${accentColor}15`
                        : "rgba(255,255,255,0.028)",
                    },
                    "&:last-child": { borderBottom: "none" },
                  }}
                >
                  {columns.map((col, colIdx) => (
                    <Box
                      key={col.key}
                      sx={{
                        px: 1.5,
                        py: 0.75,
                        textAlign: col.align ?? "left",
                        overflow: "hidden",
                        ...(colIdx === 0 && {
                          "& .MuiTypography-subtitle2, & .MuiTypography-body2:first-of-type":
                            {
                              color: "rgba(255,255,255,0.88)",
                              fontWeight: 600,
                            },
                        }),
                      }}
                    >
                      {col.render(row, idx)}
                    </Box>
                  ))}
                </Box>
              );
            })}
      </Box>
    </Box>
  );
}
