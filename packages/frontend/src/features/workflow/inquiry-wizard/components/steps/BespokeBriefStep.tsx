"use client";

import React from "react";
import { TextField } from "@mui/material";
import { fieldSx } from '../../constants/wizard-config';
import { NACtx } from '../../types';
import { Q } from '../QuestionWrapper';

export default function BespokeBriefScreen({ ctx }: { ctx: NACtx }) {
    const { responses, handleChange } = ctx;
    return (
        <Q
            title="Design it with us"
            subtitle="One or two sentences is enough. We won't put a price on this until we've agreed the package with you."
        >
            <TextField
                value={responses.bespoke_brief || ""}
                placeholder="What matters for the day?"
                onChange={(event) => handleChange("bespoke_brief", event.target.value)}
                fullWidth
                multiline
                minRows={4}
                sx={fieldSx}
                autoFocus
            />
        </Q>
    );
}
