"use client";

import { cn } from "@/lib/utils";
import {
  FolderOpen,
  LayoutGrid,
  MessageSquare,
  Workflow,
} from "lucide-react";
import { useRef, type ReactNode } from "react";

export const PROJECT_HUB_TAB_IDS = [
  "overview",
  "survey",
  "design",
  "execution",
  "finance",
  "tasks",
  "documents",
  "timeline",
  "comments",
] as const;

export type ProjectHubTabId = (typeof PROJECT_HUB_TAB_IDS)[number];

const TAB_CONFIG: {
  id: ProjectHubTabId;
  label: string;
  icon: ReactNode;
}[] = [
  { id: "overview", label: "Overview", icon: <LayoutGrid className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> },
  { id: "execution", label: "Work", icon: <Workflow className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> },
  { id: "documents", label: "Documents", icon: <FolderOpen className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> },
  { id: "timeline", label: "Activity", icon: <MessageSquare className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> },
];

export const WORK_SECTIONS = [
  { id: "survey", label: "Survey" },
  { id: "design", label: "Design & SLD" },
  { id: "execution", label: "Execution" },
  { id: "tasks", label: "Tasks" },
  { id: "finance", label: "Finance" },
] as const;

export function isProjectHubTabId(value: string | null | undefined): value is ProjectHubTabId {
  return Boolean(value && PROJECT_HUB_TAB_IDS.includes(value as ProjectHubTabId));
}

export function resolveProjectHubTab(value: string | null | undefined): ProjectHubTabId {
  if (isProjectHubTabId(value)) return value;
  return "overview";
}

export function ProjectHubTabBar({
  active,
  onChange,
  workTab = "execution",
  className,
}: {
  active: ProjectHubTabId;
  onChange: (tab: ProjectHubTabId) => void;
  workTab?: ProjectHubTabId;
  className?: string;
}) {
  const section = active === "comments" ? "timeline" : WORK_SECTIONS.some(item => item.id === active) ? "execution" : active;
  function select(id: ProjectHubTabId) {
    onChange(id === "execution" ? workTab : id);
  }
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  return (
    <nav aria-label="Project sections"
      className={cn(
        "sticky top-[3.75rem] z-30 min-w-0",
        className
      )}
    >
      <label className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-background p-3 xl:hidden">
        <span className="text-sm font-semibold">Project section</span>
        <select aria-label="Project section" className="ss-select min-h-11 min-w-0 flex-1" value={section}
          onChange={event => select(resolveProjectHubTab(event.target.value))}>
          {TAB_CONFIG.map(tab => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
        </select>
      </label>
      <div role="tablist" aria-label="Project sections" className="hidden w-full flex-wrap gap-1 rounded-xl border bg-background p-1 xl:flex">
        {TAB_CONFIG.map((tab, index) => {
          const isActive = tab.id === section;
          return (
            <button
              key={tab.id}
              type="button"
              ref={element => { buttons.current[index] = element; }}
              role="tab"
              tabIndex={isActive ? 0 : -1}
              onKeyDown={event => {
                const size = TAB_CONFIG.length;
                const next = event.key === "ArrowRight" ? (index + 1) % size
                  : event.key === "ArrowLeft" ? (index - 1 + size) % size
                  : event.key === "Home" ? 0
                  : event.key === "End" ? size - 1 : -1;
                if (next < 0) return;
                event.preventDefault();
                select(TAB_CONFIG[next].id);
                buttons.current[next]?.focus();
              }}
              aria-selected={isActive}
              aria-controls={isActive ? "project-hub-panel-" + active : undefined}
              id={`project-hub-tab-${tab.id}`}
              onClick={() => select(tab.id)}
              className={cn(
                "relative flex min-h-11 min-w-fit flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1 dark:focus-visible:ring-slate-500 sm:min-w-[5rem] sm:px-3 sm:text-[12px]",
                isActive
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-slate-100"
              )}
            >
              <span aria-hidden className="shrink-0">
                {tab.icon}
              </span>
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
