"use client";

import React from "react";
import { Box } from "@mui/material";
import { NACtx } from '../../types';
import { Q } from '../QuestionWrapper';
import { Chp } from '../SelectionChip';
import { receptionFieldsWhenSame, receptionFieldsWhenUnsure, type ReceptionSamePlace } from '../../selectors/location-answers';

const ANSWERS: { key: ReceptionSamePlace; label: string; emoji: string }[] = [
    { key: "yes", label: "Yes, same location", emoji: "📍" },
    { key: "no", label: "No, somewhere different", emoji: "🗺️" },
    { key: "unsure", label: "Not sure yet", emoji: "❓" },
];

export default function ReceptionPlaceScreen({ ctx }: { ctx: NACtx }) {
    const { responses, handleChange } = ctx;
    const answer = (responses.reception_same_place as string) || "";

    const choose = (next: ReceptionSamePlace) => {
        handleChange("reception_same_place", next);
        const fields = next === "yes"
            ? receptionFieldsWhenSame(responses)
            : next === "unsure"
                ? receptionFieldsWhenUnsure()
                : { reception_certainty: null };
        for (const [key, value] of Object.entries(fields)) {
            handleChange(key, value);
        }
    };

    return (
        <Q title="Is the reception at the same place?" subtitle="This can be different from the ceremony">
            <Box sx={{ display: "flex", gap: 2, justifyContent: "center", flexWrap: "wrap" }}>
                {ANSWERS.map((item) => (
                    <Chp key={item.key} label={item.label} emoji={item.emoji} wide
                        selected={answer === item.key}
                        onClick={() => choose(item.key)} />
                ))}
            </Box>
        </Q>
    );
}
