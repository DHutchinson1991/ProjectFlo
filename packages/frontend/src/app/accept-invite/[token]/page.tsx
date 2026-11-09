"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import TextField from "@mui/material/TextField";
import Alert from "@mui/material/Alert";
import { authApi } from "@/features/platform/auth";
import { AuthScreenShell } from "@/features/platform/auth/components/AuthScreenShell";
import { setAuthToken, setRefreshToken } from "@/shared/api/client";

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [preview, setPreview] = useState<{ first_name: string; brand_name: string } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    authApi.previewInvite(token)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch(() => {
        if (!cancelled) setLoadError("This invite is no longer valid.");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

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
      const session = await authApi.acceptInvite(token, password);
      setAuthToken(session.access_token);
      setRefreshToken(session.refresh_token);
      window.location.assign("/inquiries");
    } catch {
      setError("This invite is no longer valid.");
      setSaving(false);
    }
  };

  return (
    <AuthScreenShell
      title={preview ? `Join ${preview.brand_name}` : "Join the studio"}
      subtitle={preview
        ? `${preview.first_name ? `${preview.first_name}, set` : "Set"} the password you will use to sign in.`
        : undefined}
    >
      {loadError ? (
        <Alert severity="error">{loadError}</Alert>
      ) : !preview ? (
        <CircularProgress />
      ) : (
        <>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField fullWidth label="Password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} sx={{ mb: 2 }} />
          <TextField fullWidth label="Confirm password" type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} sx={{ mb: 2 }} />
          <Button fullWidth variant="contained" disabled={saving} onClick={submit}>
            {saving ? "Joining…" : "Set password and continue"}
          </Button>
        </>
      )}
    </AuthScreenShell>
  );
}
