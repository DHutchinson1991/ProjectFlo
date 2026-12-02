"use client";

import type { QueryClient } from "@tanstack/react-query";
import { packageTemplatesApi } from "@/features/catalog/package-templates/api";
import { packageTemplateKeys } from "@/features/catalog/package-templates/constants/query-keys";
import { servicePackagesApi, packageSetsApi } from "@/features/catalog/packages/api";
import { catalogPackageKeys } from "@/features/catalog/packages/constants/query-keys";
import { filmsApi } from "@/features/content/films/api";
import { filmListKey } from "@/features/content/films/hooks/useFilms";
import { apiClient } from "@/shared/api/client";
import { settingsApi } from "@/features/platform/settings/api";
import { settingsKeys } from "@/features/platform/settings/constants/query-keys";
import { studioSummaryKey, STUDIO_SUMMARY_STALE_MS } from "@/features/platform/studio-home/summary-key";
import { calendarApi } from "@/features/workflow/calendar/api";
import { calendarQueryKeys } from "@/features/workflow/calendar/constants/query-keys";
import { getDateRangeForView, transformBackendEvents } from "@/features/workflow/calendar/mappers/calendar-event-mapper";
import { transformBackendTasks } from "@/features/workflow/calendar/mappers/calendar-task-mapper";
import { clientsApi } from "@/features/workflow/clients/api";
import { clientKeys } from "@/features/workflow/clients/constants/query-keys";
import { userAccountsApi } from "@/features/workflow/crew/api";
import { equipmentApi } from "@/features/workflow/equipment/api";
import { inquiriesApi } from "@/features/workflow/inquiries/api";
import { inquiryListKey, INQUIRY_LIST_STALE_MS } from "@/features/workflow/inquiries/hooks/use-inquiries-list";
import { locationsApi } from "@/features/workflow/locations/api";
import { locationKeys } from "@/features/workflow/locations/hooks/useLocationsList";
import { projectsApi } from "@/features/workflow/projects/api";
import { projectKeys } from "@/features/workflow/projects/hooks/queryKeys";
import { activeTasksApi } from "@/features/workflow/tasks/api";
import { activeTasksKey, ACTIVE_TASKS_STALE_MS } from "@/features/workflow/tasks/hooks/active-tasks-key";

const LIST_STALE_MS = 5 * 60 * 1000;

const defaultLocations = { searchQuery: "", cityFilter: "all", capacityFilter: "all" as const };

function prefetchOne(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  queryFn: () => Promise<unknown>,
  staleTime = LIST_STALE_MS,
) {
  return queryClient.prefetchQuery({ queryKey, queryFn, staleTime });
}

export function prefetchRouteData(queryClient: QueryClient, brandId: number, href: string, timezone = "UTC") {
  if (href.startsWith("/inquiries")) {
    return prefetchOne(queryClient, inquiryListKey(brandId), () => inquiriesApi.getAll(), INQUIRY_LIST_STALE_MS);
  }
  if (href.startsWith("/clients")) {
    return prefetchOne(queryClient, clientKeys.lists(brandId), () => clientsApi.getAll());
  }
  if (href.startsWith("/projects")) {
    return prefetchOne(queryClient, projectKeys.lists(brandId), () => projectsApi.getAll());
  }
  if (href.startsWith("/packages")) {
    return Promise.all([
      prefetchOne(queryClient, catalogPackageKeys.library(brandId), loadPackageLibrary),
      prefetchOne(
        queryClient,
        [...packageTemplateKeys.list(brandId), "as-event-types"],
        () => packageTemplatesApi.getAllAsEventTypes(),
      ),
    ]);
  }
  if (href.startsWith("/tasks")) {
    return prefetchOne(queryClient, activeTasksKey(brandId), () => activeTasksApi.getAll(), ACTIVE_TASKS_STALE_MS);
  }
  if (href.startsWith("/crew")) {
    return prefetchOne(queryClient, ["userAccounts", brandId], () => userAccountsApi.getAll());
  }
  if (href.startsWith("/locations")) {
    return prefetchOne(
      queryClient,
      locationKeys.all(brandId, defaultLocations),
      () => locationsApi.getAll(),
    );
  }
  if (href.startsWith("/equipment")) {
    return prefetchOne(queryClient, ["equipment", "grouped", brandId], () => equipmentApi.getGroupedByCategory());
  }
  if (href.startsWith("/settings")) {
    return prefetchOne(queryClient, settingsKeys.lists(brandId), () => settingsApi.getAll(brandId));
  }
  if (href.startsWith("/films")) {
    return prefetchOne(queryClient, filmListKey(brandId), () => filmsApi.films.getAll(brandId));
  }
  if (href.startsWith("/calendar")) {
    return prefetchCalendar(queryClient, brandId, timezone);
  }
  if (href.startsWith("/dashboard")) {
    return prefetchOne(
      queryClient,
      studioSummaryKey(brandId),
      () => apiClient.get("/api/studio/summary"),
      STUDIO_SUMMARY_STALE_MS,
    );
  }
  return Promise.resolve();
}

function loadPackageLibrary() {
  return Promise.all([servicePackagesApi.getAll(), packageSetsApi.getAll()]).then(([packages, packageSets]) => ({
    packages,
    packageSets,
  }));
}

function prefetchCalendar(queryClient: QueryClient, brandId: number, timezone: string) {
  const range = getDateRangeForView(new Date(), "month");
  const start = range.start.toISOString().slice(0, 10);
  const end = range.end.toISOString().slice(0, 10);
  return Promise.all([
    prefetchOne(
      queryClient,
      calendarQueryKeys.eventsRange(brandId, start, end),
      () => calendarApi.getEventsForDateRange(range.start, range.end).then(transformBackendEvents),
    ),
    prefetchOne(
      queryClient,
      calendarQueryKeys.tasksRange(brandId, start, end),
      () =>
        calendarApi.getTasksForDateRange(range.start, range.end).then((tasks) => transformBackendTasks(tasks, timezone)),
    ),
  ]);
}

/** Warm the pages people open from the sidebar. Heavy payloads wait until the page in front is painted. */
export function prefetchStudioData(queryClient: QueryClient, brandId: number, timezone = "UTC") {
  const primary = [
    "/dashboard",
    "/inquiries",
    "/clients",
    "/projects",
    "/crew",
    "/locations",
    "/equipment",
    "/settings",
    "/packages",
  ];
  void Promise.all(primary.map((href) => prefetchRouteData(queryClient, brandId, href, timezone)));

  window.setTimeout(() => {
    void prefetchRouteData(queryClient, brandId, "/films", timezone);
    void prefetchRouteData(queryClient, brandId, "/calendar", timezone);
    void prefetchRouteData(queryClient, brandId, "/tasks", timezone);
  }, 1200);
}
