"use client";

import React from "react";
import { Box, Stack, TextField } from "@mui/material";
import { fieldSx } from '../../constants/wizard-config';
import { NACtx } from '../../types';
import { Q } from '../QuestionWrapper';
import { Suc } from '../SuccessCheck';

export default function PartnerScreen({ ctx }: { ctx: NACtx }) {
    const { responses, handleChange, handleContinue } = ctx;

    return (
        <Q title="What's your partner's name?" subtitle="Leave this blank if you don't know it yet">
            <Stack spacing={2} sx={{ width: "100%" }}>
                <Box sx={{ display: "flex", gap: 2 }}>
                    <TextField
                        value={responses.partner_first_name || ""}
                        placeholder="First name"
                        onChange={(e) => handleChange("partner_first_name", e.target.value)}
                        fullWidth sx={fieldSx} autoFocus
                    />
                    <TextField
                        value={responses.partner_last_name || ""}
                        placeholder="Last name"
                        onChange={(e) => handleChange("partner_last_name", e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleContinue()}
                        fullWidth sx={fieldSx}
                    />
                </Box>
                <Suc show={!!responses.partner_first_name} />
            </Stack>
        </Q>
    );
}
