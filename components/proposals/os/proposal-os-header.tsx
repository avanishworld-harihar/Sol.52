"use client";

import { RESIDENTIAL_TEMPLATE_OPTIONS } from "@/lib/proposal-default-preset-storage";
import type { ProposalPresetId } from "@/lib/proposal-preset-engine";
import { PresenceStack } from "@/components/workspace/presence-stack";

type Props = {
  presetId: ProposalPresetId | null;
  onChangePreset: () => void;
  customerName?: string;
  children?: React.ReactNode;
};

export function ProposalOSHeader({ presetId, onChangePreset, customerName, children }: Props) {
  const template = RESIDENTIAL_TEMPLATE_OPTIONS.find(option => option.id === presetId)?.label
    ?? (presetId === "commercial_ht" ? "HT Commercial" : presetId === "commercial_executive" ? "Commercial" : null);
  return (
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-4 sm:px-6">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight">Proposal builder</h1>
        {customerName && <p className="break-words text-sm text-muted-foreground">{customerName}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PresenceStack proposalId="builder" />
        <button type="button" onClick={onChangePreset} className="min-h-11 rounded-xl border px-3 text-sm font-semibold">Change type</button>
        {template && <span className="text-sm font-semibold text-muted-foreground">{template}</span>}
        {children}
      </div>
    </header>
  );
}
