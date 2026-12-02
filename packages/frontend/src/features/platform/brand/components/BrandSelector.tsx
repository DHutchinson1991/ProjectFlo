"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
    Box,
    Button,
    Menu,
    MenuItem,
    Typography,
    Avatar,
    Divider,
    Stack,
    ListItemIcon,
    ListItemText,
    Alert,
    Skeleton,
} from "@mui/material";
import {
    Business as BusinessIcon,
    KeyboardArrowDown as ArrowDownIcon,
    Launch as LaunchIcon,
    Add as AddIcon,
} from "@mui/icons-material";
import { useBrand } from "../BrandProvider";

interface BrandSelectorProps {
    variant?: "header" | "standalone";
    size?: "small" | "medium";
    showLabel?: boolean;
    className?: string;
}

function BrandChipSkeleton() {
    return (
        <Box
            sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                minWidth: { xs: 96, md: 120 },
                height: 44,
                px: { xs: 1, md: 1.5 },
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 1,
                bgcolor: "background.paper",
            }}
            aria-hidden
        >
            <Skeleton variant="circular" width={24} height={24} />
            <Skeleton variant="text" width={96} height={20} />
        </Box>
    );
}

export function BrandSelector({
    variant = "header",
    size = "medium",
    showLabel = false,
    className,
}: BrandSelectorProps) {
    const {
        currentBrand,
        availableBrands,
        isLoading,
        error,
        switchBrand,
    } = useBrand();

    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const open = Boolean(anchorEl);
    const brandsReady = availableBrands.length > 0;
    const menuDisabled = isLoading || !brandsReady;

    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        if (menuDisabled) return;
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const handleBrandSwitch = async (brandId: number) => {
        try {
            await switchBrand(brandId);
            handleClose();
        } catch (error) {
            console.error("Failed to switch brand:", error);
        }
    };

    const BrandAvatar = ({ brand }: { brand: { name: string } }) => (
        <Avatar
            sx={{
                width: 24,
                height: 24,
                bgcolor: "primary.main",
                fontSize: 12,
                fontWeight: "bold",
            }}
        >
            {brand.name.charAt(0).toUpperCase()}
        </Avatar>
    );

    // Keep last-known brand visible; never replace it with a spinner.
    if (!currentBrand) {
        if (isLoading) {
            return <BrandChipSkeleton />;
        }

        if (error) {
            return (
                <Alert severity="error" sx={{ minWidth: { xs: 120, md: 200 }, py: 0.5 }}>
                    Failed to load brands
                </Alert>
            );
        }

        if (!brandsReady) {
            return (
                <Alert severity="info" sx={{ minWidth: { xs: 120, md: 200 }, py: 0.5 }}>
                    No brands available
                </Alert>
            );
        }
    }

    return (
        <Box className={className} sx={{ minWidth: 0, maxWidth: "100%" }}>
            <Button
                onClick={handleClick}
                variant="outlined"
                size={size}
                disabled={menuDisabled}
                endIcon={<ArrowDownIcon />}
                aria-label={
                    currentBrand
                        ? `Current brand: ${currentBrand.name}`
                        : "Select brand"
                }
                sx={{
                    minWidth: 0,
                    maxWidth: "100%",
                    height: 44,
                    px: { xs: 1, md: 1.5 },
                    justifyContent: "space-between",
                    textTransform: "none",
                    borderColor: "divider",
                    color: "text.primary",
                    bgcolor: "background.paper",
                    "&:hover": {
                        borderColor: "primary.main",
                        bgcolor: "action.hover",
                    },
                    "& .MuiButton-endIcon": {
                        marginLeft: 0.5,
                        flexShrink: 0,
                    },
                }}
            >
                <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
                    {currentBrand ? (
                        <>
                            <BrandAvatar brand={currentBrand} />
                            <Typography
                                variant="body2"
                                sx={{
                                    fontWeight: 500,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                    maxWidth: { xs: 112, sm: 140, md: 160 },
                                }}
                            >
                                {currentBrand.name}
                            </Typography>
                        </>
                    ) : (
                        <>
                            <BusinessIcon sx={{ fontSize: 20, color: "text.secondary", flexShrink: 0 }} />
                            <Typography
                                variant="body2"
                                color="text.secondary"
                                sx={{
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                }}
                            >
                                Select Brand
                            </Typography>
                        </>
                    )}
                </Stack>
            </Button>

            <Menu
                anchorEl={anchorEl}
                open={open}
                onClose={handleClose}
                anchorOrigin={{
                    vertical: "bottom",
                    horizontal: "center",
                }}
                transformOrigin={{
                    vertical: "top",
                    horizontal: "center",
                }}
                PaperProps={{
                    sx: {
                        minWidth: 180,
                        maxWidth: 200,
                        mt: 1,
                        border: "1px solid",
                        borderColor: "divider",
                        boxShadow: 3,
                    },
                }}
            >
                {currentBrand && (
                    <>
                        <MenuItem
                            component={Link}
                            href={`/manager/brands/${currentBrand.id}`}
                            onClick={handleClose}
                            sx={{
                                py: 1,
                                "&:hover": {
                                    bgcolor: "primary.50",
                                },
                            }}
                        >
                            <ListItemIcon sx={{ minWidth: 36 }}>
                                <BrandAvatar brand={currentBrand} />
                            </ListItemIcon>
                            <ListItemText
                                primary={currentBrand.name}
                                primaryTypographyProps={{
                                    fontWeight: 600,
                                    variant: "body2",
                                }}
                            />
                            <LaunchIcon sx={{ fontSize: 14, color: "text.secondary", ml: 1 }} />
                        </MenuItem>
                        <Divider />
                    </>
                )}

                {availableBrands.length > 1 && (
                    <>
                        <Box sx={{ px: 2, py: 0.5 }}>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
                                SWITCH BRAND
                            </Typography>
                        </Box>
                        {availableBrands
                            .filter((brand) => brand.id !== currentBrand?.id)
                            .map((brand) => (
                                <MenuItem
                                    key={brand.id}
                                    onClick={() => handleBrandSwitch(brand.id)}
                                    sx={{
                                        py: 1,
                                        "&:hover": {
                                            bgcolor: "action.hover",
                                        },
                                    }}
                                >
                                    <ListItemIcon sx={{ minWidth: 36 }}>
                                        <BrandAvatar brand={brand} />
                                    </ListItemIcon>
                                    <ListItemText
                                        primary={brand.name}
                                        primaryTypographyProps={{
                                            variant: "body2",
                                        }}
                                    />
                                </MenuItem>
                            ))}
                        <Divider />
                    </>
                )}

                <MenuItem
                    component={Link}
                    href="/manager/brands/new"
                    onClick={handleClose}
                    sx={{
                        py: 1,
                        color: "text.secondary",
                        "&:hover": {
                            bgcolor: "action.hover",
                            color: "text.primary",
                        },
                    }}
                >
                    <ListItemIcon sx={{ minWidth: 36 }}>
                        <AddIcon sx={{ fontSize: 20 }} />
                    </ListItemIcon>
                    <ListItemText
                        primary="Add Brand"
                        primaryTypographyProps={{
                            variant: "body2",
                            fontWeight: 500,
                        }}
                    />
                </MenuItem>

                <MenuItem
                    component={Link}
                    href="/manager/brands"
                    onClick={handleClose}
                    sx={{
                        py: 1,
                        color: "text.secondary",
                        "&:hover": {
                            bgcolor: "action.hover",
                            color: "text.primary",
                        },
                    }}
                >
                    <ListItemIcon sx={{ minWidth: 36 }}>
                        <BusinessIcon sx={{ fontSize: 20 }} />
                    </ListItemIcon>
                    <ListItemText
                        primary="Manage Brands"
                        primaryTypographyProps={{
                            variant: "body2",
                            fontWeight: 500,
                        }}
                    />
                </MenuItem>
            </Menu>
        </Box>
    );
}

export default BrandSelector;
