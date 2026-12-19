import type { EventRecord } from "../events/types.js";
import { formatDashboardRevenue } from "./format.js";
import {
  loadDashboardMetrics,
  type DashboardMetrics,
} from "./metrics.js";

export type DashboardView = DashboardMetrics & {
  revenueDisplay: string;
};

export function toDashboardView(metrics: DashboardMetrics): DashboardView {
  return {
    ...metrics,
    revenueDisplay: formatDashboardRevenue(metrics.revenueCents),
  };
}

export async function loadDashboardView(
  event: EventRecord,
): Promise<DashboardView> {
  return toDashboardView(await loadDashboardMetrics(event));
}
