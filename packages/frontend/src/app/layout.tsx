import type { Metadata } from "next";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v14-appRouter";
import "@/shared/theme/globals.css";
import { weddingFontVariables } from "@/shared/theme/fonts";
import AppProviders from "@/features/platform/providers/AppProviders";
import { ErrorBoundary } from "@/shared/ui/ErrorBoundary";

export const metadata: Metadata = {
  title: "ProjectFlo - Freelancer Management Platform",
  description:
    "Manage your freelance business with ProjectFlo - track projects, clients, and revenue",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" style={{ colorScheme: 'dark' }} suppressHydrationWarning>
      <body className={weddingFontVariables}>
        <AppRouterCacheProvider>
          <AppProviders>
            <ErrorBoundary>
              {children}
            </ErrorBoundary>
          </AppProviders>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
