"use client";

import { cn } from "@/lib/utils";

export type HubCategoryChip = {
  id: string;
  label: string;
  count: number;
};

type Props = {
  chips: HubCategoryChip[];
  activeId: string;
  onSelect: (id: string) => void;
  className?: string;
};

export function HubCategoryChips({ chips, activeId, onSelect, className }: Props) {
  return (
    <label className={cn("block space-y-1 text-xs font-semibold", className)}>
      <span>Document category</span>
      <select value={activeId} onChange={(event) => onSelect(event.target.value)}
        className="ss-select w-full sm:max-w-md">
        {chips.map((chip, index) => (
          <option key={chip.id} value={chip.id}>
            {index ? String(index).padStart(2, "0") + ". " : ""}{chip.label} ({chip.count})
          </option>
        ))}
      </select>
    </label>
  );
}
