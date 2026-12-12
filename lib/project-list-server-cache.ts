import { revalidateTag, unstable_cache } from "next/cache";
import { isAuthSystemEnabled } from "@/lib/auth/constants";
import { listProjects, resolveDefaultOrgId } from "@/lib/project-store";

const legacyActiveProjectsTag = "legacy-active-projects";

// The default organization changes infrequently. Keep its lookup independent
// from project-list invalidations, while retrying failures on the next request.
const readLegacyOrganization = unstable_cache(async () => {
  const organizationId = await resolveDefaultOrgId();
  if (!organizationId) throw new Error("Default organization unavailable");
  return organizationId;
}, ["legacy-default-organization-v1"], { revalidate: 3600 });

// Single-workspace auth-off mode only. Signed-in reads check current
// organization membership and project assignments on every request.
export const readLegacyActiveProjects = unstable_cache(async (includeProposalFallback: boolean) => {
  const organizationId = await readLegacyOrganization();
  return listProjects({ organizationId, includeNullOrg: true, view: "active", limit: 5000, includeProposalFallback });
}, ["legacy-active-projects-v4"], { tags: [legacyActiveProjectsTag], revalidate: 300 });

export function invalidateLegacyActiveProjects() {
  if (!isAuthSystemEnabled()) revalidateTag(legacyActiveProjectsTag);
}
