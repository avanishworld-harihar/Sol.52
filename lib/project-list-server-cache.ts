import { revalidateTag, unstable_cache } from "next/cache";
import { isAuthSystemEnabled } from "@/lib/auth/constants";
import { listProjects, resolveDefaultOrgId } from "@/lib/project-store";

const legacyActiveProjectsTag = "legacy-active-projects";

// Single-workspace auth-off mode only. Signed-in reads check current
// organization membership and project assignments on every request.
export const readLegacyActiveProjects = unstable_cache(async () => {
  const organizationId = await resolveDefaultOrgId();
  if (!organizationId) return null;
  return listProjects({ organizationId, includeNullOrg: true, view: "active", limit: 5000 });
}, ["legacy-active-projects-v2"], { tags: [legacyActiveProjectsTag], revalidate: 45 });

export function invalidateLegacyActiveProjects() {
  if (!isAuthSystemEnabled()) revalidateTag(legacyActiveProjectsTag);
}
