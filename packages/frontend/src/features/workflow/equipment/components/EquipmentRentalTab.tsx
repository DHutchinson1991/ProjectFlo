"use client";

import React, { useMemo, useState } from "react";
import {
    Box,
    Button,
    Card,
    CardContent,
    Typography,
    Chip,
    TableContainer,
    Table,
    TableHead,
    TableBody,
    TableRow,
    TableCell,
    Paper,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    TextField,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { Assignment as RentalIcon, Add as AddIcon } from "@mui/icons-material";
import { EquipmentRental, CreateEquipmentRentalDto } from "@/features/workflow/equipment/types/equipment.types";
import { DEFAULT_CURRENCY, formatCurrency } from "@projectflo/shared";

interface EquipmentRentalTabProps {
    equipmentId: number;
    rentals: EquipmentRental[];
    currency: string;
    dailyRate?: number | string;
    onCreate: (data: CreateEquipmentRentalDto) => Promise<void>;
    onReturn: (id: number) => Promise<void>;
}

export function EquipmentRentalTab({
    equipmentId,
    rentals,
    currency,
    dailyRate,
    onCreate,
    onReturn,
}: EquipmentRentalTabProps) {
    const currencyCode = currency ?? DEFAULT_CURRENCY;
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({
        renter_name: "",
        renter_contact: "",
        start_date: "",
        end_date: "",
        daily_rate: String(dailyRate ?? ""),
        deposit_amount: "",
        notes: "",
    });

    const totalCost = useMemo(() => {
        if (!form.start_date || !form.end_date || !form.daily_rate) return 0;
        const start = new Date(form.start_date);
        const end = new Date(form.end_date);
        const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1);
        return days * Number(form.daily_rate || 0);
    }, [form.start_date, form.end_date, form.daily_rate]);

    const handleCreate = async () => {
        if (!form.renter_name.trim() || !form.start_date || !form.end_date) return;
        setSaving(true);
        try {
            await onCreate({
                equipment_id: equipmentId,
                renter_name: form.renter_name.trim(),
                renter_contact: form.renter_contact || undefined,
                start_date: form.start_date,
                end_date: form.end_date,
                daily_rate: Number(form.daily_rate || 0),
                total_cost: totalCost,
                deposit_amount: form.deposit_amount ? Number(form.deposit_amount) : undefined,
                notes: form.notes || undefined,
            });
            setOpen(false);
            setForm({
                renter_name: "",
                renter_contact: "",
                start_date: "",
                end_date: "",
                daily_rate: String(dailyRate ?? ""),
                deposit_amount: "",
                notes: "",
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card
            sx={{
                borderRadius: 3,
                boxShadow: "0 4px 20px rgba(0,0,0,0.5)",
                border: "1px solid rgba(52, 58, 68, 0.3)",
                background: "rgba(16, 18, 22, 0.95)",
                backdropFilter: "blur(10px)",
            }}
        >
            <CardContent sx={{ p: 3 }}>
                <Box sx={{ display: "flex", alignItems: "center", mb: 3 }}>
                    <RentalIcon sx={{ mr: 2, color: "#6b7280", fontSize: 24 }} />
                    <Typography variant="h6" sx={{ fontWeight: 700, color: "#f3f4f6", flex: 1 }}>
                        Rental History
                    </Typography>
                    <Button
                        size="small"
                        startIcon={<AddIcon />}
                        onClick={() => setOpen(true)}
                        sx={{ textTransform: "none", fontWeight: 600 }}
                    >
                        Book rental
                    </Button>
                </Box>
                {rentals.length > 0 ? (
                    <TableContainer
                        component={Paper}
                        sx={{
                            borderRadius: 2,
                            boxShadow: "0 2px 12px rgba(0,0,0,0.4)",
                            border: "1px solid rgba(52, 58, 68, 0.3)",
                            background: "rgba(22, 32, 43, 0.6)",
                            overflow: "hidden",
                        }}
                    >
                        <Table size="small">
                            <TableHead>
                                <TableRow
                                    sx={{
                                        background: "rgba(30, 41, 59, 0.8)",
                                        "& .MuiTableCell-head": {
                                            color: "#d1d5db",
                                            fontWeight: 600,
                                            fontSize: "0.8rem",
                                            py: 1.5,
                                            borderBottom: "1px solid rgba(52, 58, 68, 0.4)",
                                        },
                                    }}
                                >
                                    <TableCell>Renter</TableCell>
                                    <TableCell>Start Date</TableCell>
                                    <TableCell>End Date</TableCell>
                                    <TableCell>Daily Rate</TableCell>
                                    <TableCell>Total Cost</TableCell>
                                    <TableCell>Status</TableCell>
                                    <TableCell />
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {rentals.map((rental) => (
                                    <TableRow
                                        key={rental.id}
                                        sx={{
                                            "&:nth-of-type(odd)": { backgroundColor: "rgba(30, 41, 59, 0.3)" },
                                            "&:hover": { backgroundColor: "rgba(52, 58, 68, 0.4)", transform: "translateY(-1px)" },
                                            transition: "all 0.2s",
                                            "& .MuiTableCell-root": { borderBottom: "1px solid rgba(52, 58, 68, 0.2)", py: 1.5, fontSize: "0.85rem" },
                                        }}
                                    >
                                        <TableCell sx={{ fontWeight: 600, color: "#f3f4f6" }}>{rental.renter_name}</TableCell>
                                        <TableCell sx={{ color: "#9ca3af" }}>{new Date(rental.start_date).toLocaleDateString()}</TableCell>
                                        <TableCell sx={{ color: "#9ca3af" }}>{new Date(rental.end_date).toLocaleDateString()}</TableCell>
                                        <TableCell sx={{ fontWeight: 600, color: "#10b981" }}>{formatCurrency(Number(rental.daily_rate), currencyCode)}</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: "#60a5fa" }}>{formatCurrency(Number(rental.total_cost), currencyCode)}</TableCell>
                                        <TableCell>
                                            <Chip
                                                label={rental.status}
                                                size="small"
                                                sx={{
                                                    ...(rental.status === "Active" && { backgroundColor: alpha("#f59e0b", 0.2), color: "#f59e0b", border: "1px solid rgba(245, 158, 11, 0.3)" }),
                                                    ...(rental.status === "Completed" && { backgroundColor: alpha("#10b981", 0.2), color: "#10b981", border: "1px solid rgba(16, 185, 129, 0.3)" }),
                                                    ...(rental.status !== "Active" && rental.status !== "Completed" && { backgroundColor: alpha("#6b7280", 0.2), color: "#9ca3af", border: "1px solid rgba(107, 114, 128, 0.3)" }),
                                                    fontWeight: 600,
                                                    fontSize: "0.75rem",
                                                }}
                                            />
                                        </TableCell>
                                        <TableCell>
                                            {rental.status === "Active" && (
                                                <Button size="small" onClick={() => onReturn(rental.id)} sx={{ textTransform: "none", fontSize: "0.72rem" }}>
                                                    Return
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                ) : (
                    <Box sx={{ textAlign: "center", py: 6, background: "rgba(30, 41, 59, 0.4)", borderRadius: 2, border: "2px dashed rgba(52, 58, 68, 0.6)" }}>
                        <RentalIcon sx={{ fontSize: 48, color: "#6b7280", mb: 2 }} />
                        <Typography variant="h6" sx={{ color: "#9ca3af", fontWeight: 600 }}>No rental history available</Typography>
                        <Typography variant="body2" sx={{ color: "#6b7280" }}>Book an outgoing rental to keep this kit tracked</Typography>
                    </Box>
                )}
            </CardContent>

            <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth
                PaperProps={{ sx: { bgcolor: "#0d1629", border: "1px solid rgba(148,163,184,0.12)" } }}>
                <DialogTitle sx={{ color: "#f1f5f9", fontWeight: 700 }}>Book rental</DialogTitle>
                <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 1.5, pt: 1 }}>
                    <TextField label="Renter name" value={form.renter_name} onChange={(e) => setForm((f) => ({ ...f, renter_name: e.target.value }))} fullWidth size="small" />
                    <TextField label="Contact" value={form.renter_contact} onChange={(e) => setForm((f) => ({ ...f, renter_contact: e.target.value }))} fullWidth size="small" />
                    <Box sx={{ display: "flex", gap: 1 }}>
                        <TextField label="Start" type="date" InputLabelProps={{ shrink: true }} value={form.start_date} onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))} fullWidth size="small" />
                        <TextField label="End" type="date" InputLabelProps={{ shrink: true }} value={form.end_date} onChange={(e) => setForm((f) => ({ ...f, end_date: e.target.value }))} fullWidth size="small" />
                    </Box>
                    <Box sx={{ display: "flex", gap: 1 }}>
                        <TextField label="Daily rate" type="number" value={form.daily_rate} onChange={(e) => setForm((f) => ({ ...f, daily_rate: e.target.value }))} fullWidth size="small" />
                        <TextField label="Deposit" type="number" value={form.deposit_amount} onChange={(e) => setForm((f) => ({ ...f, deposit_amount: e.target.value }))} fullWidth size="small" />
                    </Box>
                    <Typography sx={{ color: "#94a3b8", fontSize: "0.8rem" }}>
                        Total: {formatCurrency(totalCost, currencyCode)}
                    </Typography>
                    <TextField label="Notes" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} fullWidth size="small" multiline rows={2} />
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={() => setOpen(false)} sx={{ textTransform: "none" }}>Cancel</Button>
                    <Button variant="contained" disabled={saving || !form.renter_name.trim() || !form.start_date || !form.end_date} onClick={handleCreate} sx={{ textTransform: "none" }}>
                        Save rental
                    </Button>
                </DialogActions>
            </Dialog>
        </Card>
    );
}
