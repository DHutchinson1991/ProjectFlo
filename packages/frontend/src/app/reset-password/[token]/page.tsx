"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import Alert from "@mui/material/Alert";
import { authApi } from "@/features/platform/auth";
import { AuthScreenShell } from "@/features/platform/auth/components/AuthScreenShell";

export default function ResetPasswordPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch {
      setError("This reset link is no longer valid.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthScreenShell
      title="Choose a new password"
      subtitle="This link works once."
      footer={<Link href="/login" style={{ color: "#90caf9", fontSize: "0.875rem" }}>Sign in</Link>}
    >
      {done ? (
        <Alert severity="success">Password updated. Sign in with the new password.</Alert>
      ) : (
        <>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField fullWidth label="New password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} sx={{ mb: 2 }} />
          <TextField fullWidth label="Confirm password" type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} sx={{ mb: 2 }} />
          <Button fullWidth variant="contained" disabled={saving} onClick={submit}>
            {saving ? "Saving…" : "Update password"}
          </Button>
        </>
      )}
    </AuthScreenShell>
  );
}
