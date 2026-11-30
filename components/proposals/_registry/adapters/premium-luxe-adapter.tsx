"use client";

/**
 * Adapter — Premium Luxe preset (UI label: Atelier) for the Proposal OS registry.
 *
 * DEVELOPMENT LOCKED — see `lib/atelier-proposal-lock.ts`.
 */

import { AtelierRenderer } from "@/components/proposals/atelier/atelier-renderer";
import type { PresetRendererProps } from "@/components/proposals/_registry/types";

export default function PremiumLuxeAdapter({
  data,
  pptInput,
  installerLogoUrl,
  billAuditBacked,
}: PresetRendererProps) {
  return (
    <AtelierRenderer
      data={data}
      pptInput={pptInput}
      installerLogoUrl={installerLogoUrl}
      billAuditBacked={billAuditBacked}
    />
  );
}
