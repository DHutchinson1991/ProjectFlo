"use client";

import React from "react";
import { Box } from "@mui/material";
import { NACtx } from '../../types';
import { Q } from '../QuestionWrapper';
import { Chp } from '../SelectionChip';

export default function YourRoleScreen({ ctx }: { ctx: NACtx }) {
    const { responses, handleChange } = ctx;
    const answer = (responses.getting_married as string) || "";

    return (
        <Q
            title="Are you one of the people getting married?"
            subtitle="This helps us keep your details separate from the couple"
        >
            <Box sx={{ display: "flex", gap: 2, justifyContent: "center", flexWrap: "wrap" }}>
                <Chp label="Yes" emoji="💍" selected={answer === "yes"} onClick={() => handleChange("getting_married", "yes")} wide />
                <Chp label="No" emoji="📋" selected={answer === "no"} onClick={() => handleChange("getting_married", "no")} wide />
            </Box>
        </Q>
    );
}
