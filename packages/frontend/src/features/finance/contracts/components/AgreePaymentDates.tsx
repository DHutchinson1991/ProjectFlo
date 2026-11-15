'use client';

import React, { useEffect, useState } from 'react';
import { Box, Button, Stack, TextField, Typography } from '@mui/material';
import { paymentSchedulesApi } from '@/features/finance/payment-schedules';
import { contractsApi } from '../api';
import type { Contract } from '../types';

interface MilestoneRow {
    id: number;
    label: string;
    due_date: string;
    order_index: number;
}

/**
 * Unsigned bookings can replace a calculated due date that is already past.
 * Saving writes the milestone, then refreshes unsigned contracts from the template.
 * A signed contract is not offered this control.
 */
export function AgreePaymentDates({
    inquiryId,
    estimateId,
    contracts,
    onChanged,
}: {
    inquiryId: number;
    estimateId: number | null;
    contracts: Contract[];
    onChanged: () => void;
}) {
    const [rows, setRows] = useState<MilestoneRow[]>([]);
    const [dates, setDates] = useState<Record<number, string>>({});
    const [savingId, setSavingId] = useState<number | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const signed = contracts.some((contract) => contract.status === 'Signed');
    const today = new Date().toISOString().slice(0, 10);

    useEffect(() => {
        if (!estimateId || signed) return;
        let cancelled = false;
        paymentSchedulesApi.getMilestones(estimateId)
            .then((milestones) => {
                if (cancelled) return;
                setRows(milestones.map((milestone) => ({
                    id: milestone.id,
                    label: milestone.label,
                    due_date: String(milestone.due_date),
                    order_index: milestone.order_index,
                })));
            })
            .catch(() => {
                if (!cancelled) setRows([]);
            });
        return () => { cancelled = true; };
    }, [estimateId, signed]);

    if (signed || !estimateId) return null;
    const past = rows.filter((row) => row.due_date.slice(0, 10) < today);
    if (past.length === 0) return null;

    const agree = async (row: MilestoneRow) => {
        const due = dates[row.id];
        if (!due) {
            setMessage('Choose a due date that is not already past.');
            return;
        }
        setSavingId(row.id);
        setMessage(null);
        try {
            await paymentSchedulesApi.agreeDueDate(row.id, due);
            const unsigned = contracts.filter((contract) => contract.status !== 'Signed' && contract.template_id);
            for (const contract of unsigned) {
                await contractsApi.syncTemplate(inquiryId, contract.id);
            }
            setMessage(unsigned.length > 0
                ? 'Due date agreed. The unsigned contract now uses it.'
                : 'Due date agreed. Create or sync the contract before signing.');
            onChanged();
            const milestones = await paymentSchedulesApi.getMilestones(estimateId);
            setRows(milestones.map((milestone) => ({
                id: milestone.id,
                label: milestone.label,
                due_date: String(milestone.due_date),
                order_index: milestone.order_index,
            })));
        } catch (error) {
            setMessage(error instanceof Error ? error.message : 'The due date was not saved.');
        } finally {
            setSavingId(null);
        }
    };

    return (
        <Box sx={{ mb: 2, p: 1.5, borderRadius: 2, border: '1px solid rgba(251,191,36,0.35)', bgcolor: 'rgba(251,191,36,0.06)' }}>
            <Typography sx={{ color: '#fbbf24', fontWeight: 700, fontSize: '0.85rem' }}>
                A payment date is already past
            </Typography>
            <Typography sx={{ color: '#e2e8f0', fontSize: '0.78rem', mt: 0.5 }}>
                Signing stays closed until each past date has an agreed due date. This does not change a signed contract.
            </Typography>
            <Stack spacing={1} sx={{ mt: 1.25 }}>
                {past.map((row) => (
                    <Box key={row.id} sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                        <Typography sx={{ color: '#cbd5e1', fontSize: '0.78rem', minWidth: 140 }}>
                            {row.label}: {new Date(row.due_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}
                        </Typography>
                        <TextField
                            type="date"
                            size="small"
                            value={dates[row.id] ?? ''}
                            onChange={(event) => setDates((current) => ({ ...current, [row.id]: event.target.value }))}
                            inputProps={{ min: today }}
                            sx={{ '& input': { color: '#e2e8f0', fontSize: '0.78rem' } }}
                        />
                        <Button
                            size="small"
                            variant="contained"
                            disabled={savingId === row.id}
                            onClick={() => agree(row)}
                            sx={{ textTransform: 'none' }}
                        >
                            Agree date
                        </Button>
                    </Box>
                ))}
            </Stack>
            {message && (
                <Typography sx={{ color: '#e2e8f0', fontSize: '0.75rem', mt: 1 }}>{message}</Typography>
            )}
        </Box>
    );
}
