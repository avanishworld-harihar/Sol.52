import { ProjectListPreload, ProjectsBoardPage } from "@/components/projects/projects-board-page";
import { buildProjectBoardListUrl } from "@/lib/project-list-utils";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.set(key, value);
    else for (const item of value ?? []) params.append(key, item);
  }
  return (
    <>
      <ProjectListPreload href={buildProjectBoardListUrl(params)} />
      <ProjectsBoardPage />
    </>
  );
}
