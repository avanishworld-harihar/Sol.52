export function projectHref(projectId: string, from: string, tab?: string): string {
  const source = new URL(from, "https://local.invalid");
  if (source.pathname === "/projects") source.searchParams.set("resume", projectId);
  const params = new URLSearchParams({ from: source.pathname + source.search });
  if (tab) params.set("tab", tab);
  return "/projects/" + encodeURIComponent(projectId) + "?" + params.toString();
}

export function projectReturnHref(from: string | null, leadId?: string | null): string {
  if (!from || !from.startsWith("/") || from.startsWith("//")) return "/projects";
  try {
    const url = new URL(from, "https://local.invalid");
    const customerPath = leadId ? "/customers/" + encodeURIComponent(leadId) : null;
    if (url.origin === "https://local.invalid" && (url.pathname === "/projects" || url.pathname === customerPath)) {
      return url.pathname + url.search;
    }
  } catch {
    // Fall back to the projects list when a saved link is invalid.
  }
  return "/projects";
}
