"use client";

import React, { useEffect, useRef, useState } from "react";
import Box from "@mui/material/Box";
import Alert from "@mui/material/Alert";
import CircularProgress from "@mui/material/CircularProgress";
import TextField from "@mui/material/TextField";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputAdornment from "@mui/material/InputAdornment";
import IconButton from "@mui/material/IconButton";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import EmailOutlined from "@mui/icons-material/EmailOutlined";
import LockOutlined from "@mui/icons-material/LockOutlined";
import Link from "next/link";
import { useAuth } from "@/features/platform/auth";
import { ApiError, API_UNREACHABLE_MESSAGE, DATABASE_UNAVAILABLE_MESSAGE } from "@/shared/api/client";

interface LoginFormProps {
  emailFieldId?: string;
  passwordFieldId?: string;
  onSuccess?: () => void;
}

const inputSx = {
  "& .MuiInputLabel-root": {
    color: "rgba(255,255,255,0.5)",
    "&.Mui-focused": { color: "#90caf9" },
  },
  "& .MuiOutlinedInput-root": {
    color: "#ffffff",
    borderRadius: "12px",
    backgroundColor: "rgba(255,255,255,0.04)",
    transition: "all 0.2s ease",
    "& fieldset": {
      borderColor: "rgba(255,255,255,0.1)",
      transition: "border-color 0.2s ease",
    },
    "&:hover fieldset": { borderColor: "rgba(255,255,255,0.25)" },
    "&.Mui-focused fieldset": { borderColor: "#2196F3" },
    "&.Mui-focused": { backgroundColor: "rgba(255,255,255,0.04)" },
    "& input:-webkit-autofill, & input:-webkit-autofill:hover, & input:-webkit-autofill:focus": {
      WebkitBoxShadow: "0 0 0 100px #1a1a2e inset !important",
      WebkitTextFillColor: "#ffffff !important",
      caretColor: "#ffffff",
      borderRadius: "12px",
    },
  },
  "& .MuiInputAdornment-root .MuiSvgIcon-root": {
    color: "rgba(255,255,255,0.3)",
    fontSize: "1.2rem",
  },
};

const DEV_LOGIN_EMAIL = process.env.NEXT_PUBLIC_DEV_LOGIN_EMAIL ?? "";
const DEV_LOGIN_PASSWORD = process.env.NEXT_PUBLIC_DEV_LOGIN_PASSWORD ?? "";
const DEV_AUTO_LOGIN = process.env.NEXT_PUBLIC_DEV_AUTO_LOGIN === "true";

function readableLoginError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === "unauthorized") return "Incorrect email or password.";
    if (error.kind === "network") return API_UNREACHABLE_MESSAGE;
    if (error.kind === "database") return DATABASE_UNAVAILABLE_MESSAGE;
    if (error.kind === "server") return `The Project Flo API returned an error (HTTP ${error.status}). Try again.`;
  }
  const raw = error instanceof Error ? error.message : "An unknown error occurred";
  try {
    const parsed = JSON.parse(raw) as { message?: string | string[] };
    if (Array.isArray(parsed.message)) return parsed.message.join(", ");
    if (typeof parsed.message === "string" && parsed.message) return parsed.message;
  } catch {
    // Response body was not JSON.
  }
  return raw;
}

export function LoginForm({
  emailFieldId = "email",
  passwordFieldId = "password",
  onSuccess,
}: LoginFormProps) {
  const { login, isAuthenticated, isLoading: authLoading } = useAuth();
  const [email, setEmail] = useState(DEV_LOGIN_EMAIL);
  const [password, setPassword] = useState(DEV_LOGIN_PASSWORD);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const autoLoginStarted = useRef(false);

  const submitCredentials = async (nextEmail: string, nextPassword: string) => {
    const trimmedEmail = nextEmail.trim();
    if (!trimmedEmail || !nextPassword) {
      setError("Enter your email and password.");
      return;
    }

    setIsLoading(true);
    setError("");
    try {
      await login({ email: trimmedEmail, password: nextPassword, rememberMe });
      onSuccess?.();
    } catch (err) {
      console.error("Login error:", err);
      setError(readableLoginError(err));
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading || isAuthenticated) return;
    if (!DEV_AUTO_LOGIN || autoLoginStarted.current || !DEV_LOGIN_EMAIL || !DEV_LOGIN_PASSWORD) {
      return;
    }
    if (new URLSearchParams(window.location.search).has("manual")) {
      return;
    }
    autoLoginStarted.current = true;
    void submitCredentials(DEV_LOGIN_EMAIL, DEV_LOGIN_PASSWORD);
  }, [authLoading, isAuthenticated]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitCredentials(email, password);
  };

  return (
    <Box component="form" onSubmit={handleSubmit} noValidate>
      {error && (
        <Alert
          severity="error"
          sx={{
            mb: 2.5,
            borderRadius: "10px",
            bgcolor: "rgba(211,47,47,0.12)",
            color: "#f48fb1",
            border: "1px solid rgba(211,47,47,0.25)",
            "& .MuiAlert-icon": { color: "#f48fb1" },
          }}
        >
          {error}
        </Alert>
      )}

      <TextField
        margin="normal"
        required
        fullWidth
        id={emailFieldId}
        label="Email Address"
        name="email"
        autoComplete="email"
        autoFocus
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        disabled={isLoading}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <EmailOutlined />
            </InputAdornment>
          ),
        }}
        sx={inputSx}
      />

      <TextField
        margin="normal"
        required
        fullWidth
        name="password"
        label="Password"
        type={showPassword ? "text" : "password"}
        id={passwordFieldId}
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        disabled={isLoading}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <LockOutlined />
            </InputAdornment>
          ),
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                aria-label="toggle password visibility"
                onClick={() => setShowPassword(!showPassword)}
                edge="end"
                size="small"
                sx={{ color: "rgba(255,255,255,0.3)" }}
              >
                {showPassword ? <VisibilityOff /> : <Visibility />}
              </IconButton>
            </InputAdornment>
          ),
        }}
        sx={inputSx}
      />

      <FormControlLabel
        control={
          <Checkbox
            checked={rememberMe}
            onChange={(event) => setRememberMe(event.target.checked)}
            disabled={isLoading}
            sx={{
              color: "rgba(255,255,255,0.45)",
              "&.Mui-checked": { color: "#90caf9" },
              "&.Mui-disabled": { color: "rgba(255,255,255,0.18)" },
            }}
          />
        }
        label="Remember me"
        sx={{
          mt: 1.5,
          color: "rgba(255,255,255,0.72)",
          "& .MuiFormControlLabel-label": {
            fontSize: "0.875rem",
          },
        }}
      />

      <Button
        type="submit"
        fullWidth
        variant="contained"
        disabled={isLoading}
        sx={{
          mt: 3.5,
          mb: 1,
          py: 1.5,
          borderRadius: "12px",
          textTransform: "none",
          fontSize: "0.95rem",
          fontWeight: 600,
          letterSpacing: "0.01em",
          background: "linear-gradient(135deg, #2196F3 0%, #21CBF3 100%)",
          boxShadow: "0 4px 16px rgba(33,150,243,0.3)",
          transition: "all 0.2s ease",
          "&:hover": {
            background: "linear-gradient(135deg, #1e88e5 0%, #1ec3eb 100%)",
            boxShadow: "0 6px 24px rgba(33,150,243,0.4)",
            transform: "translateY(-1px)",
          },
          "&:active": { transform: "translateY(0)" },
          "&.Mui-disabled": {
            background: "rgba(255,255,255,0.08)",
            color: "rgba(255,255,255,0.3)",
          },
        }}
      >
        {isLoading ? (
          <CircularProgress size={22} sx={{ color: "#ffffff" }} />
        ) : (
          "Sign In"
        )}
      </Button>
      <Box sx={{ textAlign: "center", mt: 1 }}>
        <Link href="/forgot-password" style={{ color: "#90caf9", fontSize: "0.875rem" }}>
          Forgot password?
        </Link>
      </Box>
    </Box>
  );
}
