"use client";

import { ProjectOpsHealthRing } from "@/components/projects/ops/project-ops-health-ring";
import { ProjectOpsMetricsStrip } from "@/components/projects/ops/project-ops-metrics-strip";
import { ProjectOpsPaymentsDue } from "@/components/projects/ops/project-ops-payments-due";
import { ProjectOpsDashboardSkeleton } from "@/components/projects/ops/project-ops-dashboard-skeleton";
import { ProjectOpsStageBreakdown } from "@/components/projects/ops/project-ops-stage-breakdown";
import { ProjectOpsUrgentList } from "@/components/projects/ops/project-ops-urgent-list";
import { ProjectOpsReports } from "@/components/projects/ops/project-ops-reports";
import type { ProjectDashboardStats, ProjectListItem } from "@/lib/project-api-client";
import { cn } from "@/lib/utils";
import { useState } from "react";

function OpsDashboardBody({
  stats,
  projects,
  className,
  onPendingCollectionClick,
}: {
  stats: ProjectDashboardStats | null | undefined;
  projects: ProjectListItem[] | null | undefined;
  className?: string;
  onPendingCollectionClick?: () => void;
}) {
  return (
    <section
      className={cn("space-y-3 sm:space-y-4", className)}
      aria-label="Operations dashboard"
    >
      <ProjectOpsMetricsStrip
        stats={stats}
        onPendingCollectionClick={onPendingCollectionClick}
      />

      <div className="grid gap-2 max-sm:gap-1.5 sm:gap-4 lg:grid-cols-12">
        <ProjectOpsHealthRing stats={stats} className="lg:col-span-5" />
        <ProjectOpsStageBreakdown stats={stats} className="lg:col-span-7" />
        {projects && <ProjectOpsUrgentList projects={projects} className="lg:col-span-6" />}
        {projects && <ProjectOpsPaymentsDue projects={projects} className="lg:col-span-6" />}
      </div>
      <ProjectOpsReports />
    </section>
  );
}

export function ProjectOpsDashboard({
  stats,
  projects,
  loading,
  onOpenChange,
  className,
  onPendingCollectionClick,
}: {
  stats: ProjectDashboardStats | null | undefined;
  projects: ProjectListItem[] | null | undefined;
  loading?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  onPendingCollectionClick?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className={cn("rounded-xl border bg-background p-3", className)}
      onToggle={event => {
        const expanded = event.currentTarget.open;
        setOpen(expanded);
        onOpenChange?.(expanded);
      }}>
      <summary className="cursor-pointer text-sm font-semibold">Performance and collections</summary>
      {open && (
        <div className="mt-3">
          {loading && !stats ? <ProjectOpsDashboardSkeleton /> : (
            <OpsDashboardBody stats={stats} projects={projects} onPendingCollectionClick={onPendingCollectionClick} />
          )}
        </div>
      )}
    </details>
  );
}
