"use client";

import { useState } from "react";
import Link from "next/link";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import Alert from "@mui/material/Alert";
import { authApi } from "@/features/platform/auth";
import { AuthScreenShell } from "@/features/platform/auth/components/AuthScreenShell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [resetUrl, setResetUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    setError("");
    try {
      const result = await authApi.forgotPassword(email.trim());
      setResetUrl(result.resetUrl ?? null);
      setSent(true);
    } catch {
      setError("Could not send the reset email.");
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async () => {
    if (!resetUrl) return;
    await navigator.clipboard.writeText(resetUrl);
    setCopied(true);
  };

  return (
    <AuthScreenShell
      title="Reset your password"
      subtitle="We will email a one-time link if that account exists."
      footer={<Link href="/login" style={{ color: "#90caf9", fontSize: "0.875rem" }}>Back to sign in</Link>}
    >
      {sent ? (
        <Alert severity="success">
          {resetUrl
            ? "Mail is not configured. Copy this one-time link. It expires in one hour."
            : "If that account exists, we sent a reset link."}
          {resetUrl && (
            <>
              <Typography variant="body2" sx={{ mt: 1, wordBreak: "break-all" }}>{resetUrl}</Typography>
              <Button size="small" sx={{ mt: 1 }} onClick={copyLink}>{copied ? "Copied" : "Copy link"}</Button>
            </>
          )}
        </Alert>
      ) : (
        <>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField
            fullWidth
            label="Email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            sx={{ mb: 2 }}
          />
          <Button fullWidth variant="contained" disabled={saving || !email.trim()} onClick={submit}>
            {saving ? "Sending…" : "Send reset link"}
          </Button>
        </>
      )}
    </AuthScreenShell>
  );
}
