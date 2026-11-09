"use client";

import React, { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/features/platform/auth";
import { AuthScreenShell } from "@/features/platform/auth/components/AuthScreenShell";
import { LoginForm } from "@/features/platform/auth/components/LoginForm";
import { resolvePostLoginPath } from "@/features/platform/auth/post-login-path";

function LoginScreenContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, user } = useAuth();
  const destination = resolvePostLoginPath(user, searchParams.get("returnTo"));

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(destination);
    }
  }, [destination, isAuthenticated, router]);

  return (
    <AuthScreenShell title="Welcome back" subtitle="Sign in to your account to continue">
      <LoginForm />
    </AuthScreenShell>
  );
}

export function LoginScreen() {
  return (
    <Suspense>
      <LoginScreenContent />
    </Suspense>
  );
}
