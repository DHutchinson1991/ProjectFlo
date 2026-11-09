"use client";

import { Box, Typography, Stack, IconButton } from "@mui/material";
import { alpha } from "@mui/material/styles";
import {
    Email as EmailIcon,
    Phone as PhoneIcon,
    LocationOn as LocationOnIcon,
    Language as LanguageIcon,
} from "@mui/icons-material";
import { useReveal, revealSx } from "@/features/workflow/proposals/utils/portal/animations";
import type { PortalThemeColors } from "@/features/workflow/proposals/utils/portal/themes";
import type { ProposalBranding, PublicProposalBrand } from "@/features/workflow/proposals/types";

interface FooterSectionProps {
    brand: PublicProposalBrand | null;
    colors: PortalThemeColors;
    isDark: boolean;
    branding?: ProposalBranding | null;
}

export default function FooterSection({ brand, colors, isDark, branding }: FooterSectionProps) {
    const footerReveal = useReveal();
    if (!brand) return null;

    const brandName = brand.display_name || brand.name || "";
    const brandInitial = brandName.charAt(0).toUpperCase();
    const about = branding?.aboutText?.trim() || brand.description;
    const tagline = branding?.tagline?.trim();
    const instagram = branding?.socialLinks?.instagram?.trim();
    const contact = branding?.contactDisplay;
    const showEmail = (contact?.showEmail ?? true) && Boolean(brand.email);
    const showPhone = (contact?.showPhone ?? true) && Boolean(brand.phone);
    const showAddress = (contact?.showAddress ?? true) && Boolean(brand.address_line1);
    const footerText = branding?.showFooter === false ? "" : branding?.footerText?.trim() || "";
    const showContact = showEmail || showPhone || showAddress;

    return (
        <Box
            ref={footerReveal.ref}
            sx={{
                borderTop: `1px solid ${alpha(colors.border, 0.4)}`,
                background: isDark
                    ? `radial-gradient(ellipse 80% 50% at 50% 0%, ${alpha(colors.accent, 0.04)} 0%, ${alpha(colors.card, 0.5)} 70%)`
                    : colors.card,
                py: { xs: 6, md: 8 }, px: 3,
                ...revealSx(footerReveal.visible, 0),
            }}
        >
            <Box sx={{ maxWidth: 680, mx: "auto" }}>
                <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={4}>
                    <Box>
                        {brand.logo_url ? (
                            <Box component="img" src={brand.logo_url} alt={brandName} sx={{ height: 36, width: "auto", objectFit: "contain", mb: 1.5 }} />
                        ) : brandInitial ? (
                            <Box
                                sx={{
                                    width: 32, height: 32, borderRadius: "50%",
                                    background: `linear-gradient(135deg, ${colors.gradient1}, ${colors.gradient2})`,
                                    display: "flex", alignItems: "center", justifyContent: "center", mb: 1.5, opacity: 0.8,
                                }}
                            >
                                <Typography sx={{ color: "#fff", fontWeight: 700, fontSize: "0.85rem", lineHeight: 1 }}>{brandInitial}</Typography>
                            </Box>
                        ) : null}
                        <Typography sx={{ fontWeight: 600, color: colors.text, fontSize: "0.95rem", mb: 0.75 }}>{brandName}</Typography>
                        {tagline && (
                            <Typography sx={{ color: colors.accent, maxWidth: 320, fontSize: "0.78rem", letterSpacing: "0.04em", mb: 1 }}>{tagline}</Typography>
                        )}
                        {about && (
                            <Typography sx={{ color: colors.muted, maxWidth: 320, fontSize: "0.82rem", lineHeight: 1.6 }}>{about}</Typography>
                        )}
                        {footerText && (
                            <Typography sx={{ color: colors.muted, maxWidth: 320, fontSize: "0.82rem", lineHeight: 1.6, mt: 1.25 }}>{footerText}</Typography>
                        )}
                        {instagram && (
                            <Typography
                                component="a"
                                href={instagram}
                                target="_blank"
                                rel="noopener noreferrer"
                                sx={{ display: "inline-block", color: colors.muted, fontSize: "0.82rem", mt: 1.25, textDecoration: "none", "&:hover": { color: colors.accent } }}
                            >
                                Instagram
                            </Typography>
                        )}
                        {brand.website && (
                            <IconButton
                                size="small" component="a" href={brand.website} target="_blank" rel="noopener noreferrer"
                                sx={{ color: colors.muted, mt: 1.5, transition: "color 0.2s ease, transform 0.2s ease", "&:hover": { color: colors.accent, transform: "scale(1.1)" } }}
                            >
                                <LanguageIcon sx={{ fontSize: 18 }} />
                            </IconButton>
                        )}
                    </Box>
                    {showContact && (
                    <Box>
                        <Typography sx={{ color: colors.accent, textTransform: "uppercase", letterSpacing: 2, fontWeight: 700, display: "block", mb: 2, fontSize: "0.6rem" }}>
                            Get in Touch
                        </Typography>
                        <Stack spacing={1.5}>
                            {showEmail && brand.email && (
                                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                                    <EmailIcon sx={{ fontSize: 15, color: alpha(colors.muted, 0.6) }} />
                                    <Typography component="a" href={`mailto:${brand.email}`} sx={{ color: colors.muted, textDecoration: "none", fontSize: "0.85rem", transition: "color 0.2s ease", "&:hover": { color: colors.accent } }}>
                                        {brand.email}
                                    </Typography>
                                </Box>
                            )}
                            {showPhone && brand.phone && (
                                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                                    <PhoneIcon sx={{ fontSize: 15, color: alpha(colors.muted, 0.6) }} />
                                    <Typography component="a" href={`tel:${brand.phone}`} sx={{ color: colors.muted, textDecoration: "none", fontSize: "0.85rem", transition: "color 0.2s ease", "&:hover": { color: colors.accent } }}>
                                        {brand.phone}
                                    </Typography>
                                </Box>
                            )}
                            {showAddress && brand.address_line1 && (
                                <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5 }}>
                                    <LocationOnIcon sx={{ fontSize: 15, color: alpha(colors.muted, 0.6), mt: 0.15 }} />
                                    <Typography sx={{ color: colors.muted, fontSize: "0.85rem" }}>
                                        {brand.address_line1}
                                        {brand.city && `, ${brand.city}`}
                                        {brand.state && `, ${brand.state}`}
                                    </Typography>
                                </Box>
                            )}
                        </Stack>
                    </Box>
                    )}
                </Stack>
            </Box>
        </Box>
    );
}
