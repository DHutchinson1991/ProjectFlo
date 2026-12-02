"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useBrand } from "@/features/platform/brand";
import { STUDIO_ROUTES } from "./studio-routes";

/**
 * Compiles and fetches the other studio pages while the one on screen is already up.
 * The first click after that reads from cache instead of waiting on a fresh compile.
 */
export function StudioRouteWarmer() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { currentBrand } = useBrand();
  const brandId = currentBrand?.id;

  useEffect(() => {
    if (!brandId) return;
    const timer = window.setTimeout(() => {
      const timezone = currentBrand?.timezone ?? "UTC";
      void import("./warm-studio").then((mod) => {
        mod.prefetchStudioData(queryClient, brandId, timezone);
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [brandId, currentBrand?.timezone, queryClient]);

  useEffect(() => {
    let cancelled = false;
    const routes = STUDIO_ROUTES;
    let index = 0;

    const warmNext = () => {
      if (cancelled || index >= routes.length) return;
      const href = routes[index];
      index += 1;
      router.prefetch(href);
      if (process.env.NODE_ENV !== "development") {
        window.setTimeout(warmNext, 40);
        return;
      }
      void fetch(href, { credentials: "same-origin" }).finally(() => {
        if (!cancelled) window.setTimeout(warmNext, 40);
      });
    };

    const start = window.setTimeout(warmNext, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(start);
    };
  }, [router]);

  return null;
}
