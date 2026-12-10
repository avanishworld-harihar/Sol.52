"use client";

import { ProjectHubAdvanceSheet } from "@/components/projects/hub/project-hub-advance-sheet";
import { ProjectHubHeader } from "@/components/projects/hub/project-hub-header";
import { ProjectHubOverviewTab } from "@/components/projects/hub/project-hub-overview-tab";
import { ProjectHubCommentsTab } from "@/components/projects/hub/project-hub-comments-tab";
import { ProjectHubDocumentsTab } from "@/components/projects/hub/project-hub-documents-tab";
import { ProjectHubDesignTab } from "@/components/projects/hub/project-hub-design-tab";
import { ProjectHubSurveyTab } from "@/components/projects/hub/project-hub-survey-tab";
import { ProjectHubTasksTab } from "@/components/projects/hub/project-hub-tasks-tab";
import { ProjectHubTimelineTab } from "@/components/projects/hub/project-hub-timeline-tab";
import { ProjectHubFinanceTab } from "@/components/projects/hub/project-hub-finance-tab";
import { ProjectHubExecutionTab } from "@/components/projects/hub/project-hub-execution-tab";
import { ProjectHubSkeleton } from "@/components/projects/hub/project-hub-skeleton";
import {
  ProjectHubTabBar,
  WORK_SECTIONS,
  resolveProjectHubTab,
  type ProjectHubTabId,
} from "@/components/projects/hub/project-hub-tab-bar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast-center";
import { WorkspacePage, WorkspaceStaggerItem } from "@/components/workspace";
import { revalidateProjectHubCaches } from "@/lib/project-hub-cache";
import { projectDisplayName } from "@/lib/project-list-utils";
import { useAppSession } from "@/hooks/use-app-session";
import { useShell } from "@/lib/shell-context";
import {
  advanceProjectStage,
  completeProject,
  fetchProjectDetail,
  patchProject,
  projectDetailKey,
} from "@/lib/project-api-client";
import {
  getNextStage,
  isProjectStageId,
  STAGE_LABELS,
  type NmSubstatus,
  type ProjectStageStatus,
} from "@/lib/project-stages";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import useSWR from "swr";

export function ProjectHubClient({ projectId }: { projectId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { setActiveWorkspace, clearActiveWorkspace } = useShell();
  const detailKey = projectDetailKey(projectId);

  const tabFromUrl = searchParams.get("tab");
  const resolvedTab = useMemo(() => resolveProjectHubTab(tabFromUrl), [tabFromUrl]);
  const [activeTab, setActiveTab] = useState<ProjectHubTabId>(resolvedTab);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const { session: appSession } = useAppSession();
  const [exceptionReason, setExceptionReason] = useState("");
  const [testingConfirmed, setTestingConfirmed] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completionDate, setCompletionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [completionNote, setCompletionNote] = useState("");

  useEffect(() => {
    setActiveTab(resolvedTab);
  }, [resolvedTab]);

  const handleTabChange = useCallback(
    (tab: ProjectHubTabId) => {
      setActiveTab(tab);
      const qs = tab === "overview" ? "" : `?tab=${tab}`;
      router.replace(`/projects/${encodeURIComponent(projectId)}${qs}`, { scroll: false });
    },
    [projectId, router]
  );

  const { data: project, error, isLoading, mutate } = useSWR(
    detailKey,
    fetchProjectDetail,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      dedupingInterval: 5_000,
    }
  );

  useEffect(() => {
    if (!project) return;
    const href = `/projects/${encodeURIComponent(projectId)}`;
    setActiveWorkspace({
      id: project.id,
      label: projectDisplayName(project),
      href,
      type: "project",
    });
    return () => clearActiveWorkspace();
  }, [clearActiveWorkspace, project, projectId, setActiveWorkspace]);

  const refreshHub = useCallback(async () => {
    await revalidateProjectHubCaches(projectId);
    await mutate();
  }, [mutate, projectId]);

  const handleStageStatusChange = useCallback(
    async (stageStatus: ProjectStageStatus) => {
      if (!project || stageStatus === project.stage_status) return;
      setStatusBusy(true);
      try {
        const res = await patchProject(projectId, { stage_status: stageStatus });
        if (!res.ok) throw new Error(res.error ?? "patch_failed");
        await refreshHub();
        toast.success("Stage status updated", stageStatus.replace(/_/g, " "));
      } catch (e) {
        toast.error(
          "Could not update stage status",
          e instanceof Error ? e.message : "Unknown error"
        );
      } finally {
        setStatusBusy(false);
      }
    },
    [project, projectId, refreshHub, toast]
  );

  const handleNmSubstatusChange = useCallback(
    async (nmSubstatus: NmSubstatus) => {
      if (!project || nmSubstatus === project.nm_substatus) return;
      setStatusBusy(true);
      try {
        const res = await patchProject(projectId, { nm_substatus: nmSubstatus });
        if (!res.ok) throw new Error(res.error ?? "patch_failed");
        await refreshHub();
        toast.success("Net metering status updated");
      } catch (e) {
        toast.error(
          "Could not update net metering status",
          e instanceof Error ? e.message : "Unknown error"
        );
      } finally {
        setStatusBusy(false);
      }
    },
    [project, projectId, refreshHub, toast]
  );

  const handleAdvanceConfirm = useCallback(async () => {
    if (!project) return;
    const currentStage = isProjectStageId(project.current_stage) ? project.current_stage : null;
    const nextStage = currentStage ? getNextStage(currentStage) : null;
    if (!nextStage) return;

    setStatusBusy(true);
    try {
      const res = await advanceProjectStage(projectId);
      if (!res.ok) throw new Error(res.error ?? "advance_failed");
      await refreshHub();
      setAdvanceOpen(false);
      toast.success(
        "Stage advanced",
        `${STAGE_LABELS[currentStage!]} → ${STAGE_LABELS[nextStage]}`
      );
    } catch (e) {
      toast.error("Could not advance stage", e instanceof Error ? e.message : "Unknown error");
    } finally {
      setStatusBusy(false);
    }
  }, [project, projectId, refreshHub, toast]);

  const handleComplete = useCallback(async () => {
    if (!completionDate || !testingConfirmed) return;
    setStatusBusy(true);
    try {
      const res = await completeProject(projectId, { completionDate, note: completionNote, testingConfirmed, exceptionReason });
      if (!res.ok) throw new Error(res.error ?? "complete_failed");
      await refreshHub();
      setCompleteOpen(false);
      toast.success("Project completed", "Moved to Completed with a permanent timeline record.");
    } catch (e) {
      toast.error("Could not complete project", e instanceof Error ? e.message : "Unknown error");
    } finally {
      setStatusBusy(false);
    }
  }, [completionDate, completionNote, testingConfirmed, exceptionReason, projectId, refreshHub, toast]);

  if (isLoading && !project) {
    return <ProjectHubSkeleton />;
  }

  if (error || !project) {
    return (
      <WorkspacePage tone="projects">
        <WorkspaceStaggerItem>
          <Card
            className="border-red-200/90 bg-red-50/90 dark:border-red-900/50 dark:bg-red-950/30"
            role="alert"
            aria-live="polite"
          >
            <CardContent className="space-y-3 p-5">
              <p className="text-sm font-extrabold text-red-800 dark:text-red-200">
                Project not found
              </p>
              <p className="text-xs font-medium text-red-700 dark:text-red-300">
                {error instanceof Error
                  ? error.message
                  : "This project may have been removed or is not yet available."}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => void mutate()}>
                  Retry
                </Button>
                <Button type="button" size="sm" asChild>
                  <Link href="/projects">Back to projects</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </WorkspaceStaggerItem>
      </WorkspacePage>
    );
  }

  return (
    <WorkspacePage tone="projects">
      <WorkspaceStaggerItem>
        <ProjectHubHeader
          project={project}
          statusBusy={statusBusy}
          onAdvanceClick={() => setAdvanceOpen(true)}
          onCompleteClick={() => { setTestingConfirmed(false); setExceptionReason(""); setCompleteOpen(true); }}
          onStageStatusChange={handleStageStatusChange}
          onNmSubstatusChange={handleNmSubstatusChange}
        />
      </WorkspaceStaggerItem>

      <WorkspaceStaggerItem>
        <ProjectHubTabBar active={activeTab} onChange={handleTabChange} />
      </WorkspaceStaggerItem>

      {activeTab === "overview" && project.next_action?.trim() && project.current_stage !== "completed" && (
        <WorkspaceStaggerItem>
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/60 p-4 dark:border-teal-900 dark:bg-teal-950/25" aria-label="Next project action">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-teal-800 dark:text-teal-300">Next action</p>
              <p className="mt-1 break-words text-base font-semibold">{project.next_action}</p>
            </div>
            <Button variant="outline" className="min-h-11" onClick={() => handleTabChange("tasks")}>Open tasks</Button>
          </section>
        </WorkspaceStaggerItem>
      )}

      {(WORK_SECTIONS.some(section => section.id === activeTab) || activeTab === "timeline" || activeTab === "comments") && (
        <nav aria-label={activeTab === "timeline" || activeTab === "comments" ? "Activity views" : "Project work views"} className="flex flex-wrap gap-2">
          {(activeTab === "timeline" || activeTab === "comments"
            ? [{id: "timeline", label: "Timeline"}, {id: "comments", label: "Team comments"}] as const
            : WORK_SECTIONS).map(section => <Button key={section.id} id={"project-hub-tab-" + section.id + "-sub"}
              variant={activeTab === section.id ? "default" : "outline"} className="min-h-11"
              aria-pressed={activeTab === section.id} onClick={() => handleTabChange(section.id)}>{section.label}</Button>)}
        </nav>
      )}

      <WorkspaceStaggerItem className="min-w-0 overflow-x-hidden">
        {activeTab === "overview" ? <ProjectHubOverviewTab project={project} /> : null}
        {activeTab === "survey" ? (
          <ProjectHubSurveyTab project={project} enabled />
        ) : null}
        {activeTab === "design" ? (
          <ProjectHubDesignTab project={project} enabled />
        ) : null}
        {activeTab === "execution" ? <ProjectHubExecutionTab project={project} onOpenTasks={() => handleTabChange("tasks")} /> : null}
        {activeTab === "finance" ? <ProjectHubFinanceTab project={project} /> : null}
        {activeTab === "tasks" ? <ProjectHubTasksTab project={project} enabled /> : null}
        {activeTab === "documents" ? (
          <ProjectHubDocumentsTab project={project} enabled />
        ) : null}
        {activeTab === "timeline" ? (
          <ProjectHubTimelineTab project={project} enabled />
        ) : null}
        {activeTab === "comments" ? (
          <ProjectHubCommentsTab project={project} enabled />
        ) : null}
      </WorkspaceStaggerItem>

      <ProjectHubAdvanceSheet
        open={advanceOpen}
        project={project}
        busy={statusBusy}
        onClose={() => !statusBusy && setAdvanceOpen(false)}
        onConfirm={handleAdvanceConfirm}
      />

      {completeOpen ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-white/10 dark:bg-[#0c1017] sm:rounded-2xl">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Review commissioning</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Completion is saved in the project timeline. Pending tasks and payments remain visible for follow-up.
            </p>
            <label className="mt-4 block text-xs font-bold uppercase tracking-wide text-slate-500">Completion date</label>
            <input type="date" value={completionDate} onChange={(e) => setCompletionDate(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-white/5" />
            <label className="mt-3 block text-xs font-bold uppercase tracking-wide text-slate-500">Handover note (optional)</label>
            <textarea value={completionNote} onChange={(e) => setCompletionNote(e.target.value)} maxLength={500} rows={3} placeholder="Commissioning, handover or pending collection note" className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-white/10 dark:bg-white/5" />
            <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" checked={testingConfirmed} onChange={event => setTestingConfirmed(event.target.checked)} /> Site testing and commissioning checks are complete.</label>
            {appSession?.gates.orgRole === "company_admin" && <details className="mt-3 rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer">Record a commissioning exception</summary>
              <textarea aria-label="Commissioning exception reason" className="mt-2 w-full rounded-lg border bg-background p-2" rows={2} maxLength={500} value={exceptionReason} onChange={event => setExceptionReason(event.target.value)} />
            </details>}
            <div className="mt-5 flex gap-2">
              <Button variant="outline" className="flex-1" disabled={statusBusy} onClick={() => setCompleteOpen(false)}>Cancel</Button>
              <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700" disabled={statusBusy || !completionDate || !testingConfirmed} onClick={() => void handleComplete()}>{statusBusy ? "Completing…" : "Complete project"}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </WorkspacePage>
  );
}
