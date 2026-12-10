"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-center";
import { PROJECT_DOCUMENT_MAX_BYTES } from "@/lib/project-document-types";
import { cn } from "@/lib/utils";

type Props = {
  categoryLabel: string;
  accept: string;
  disabled?: boolean;
  onFile: (file: File) => Promise<void>;
  onUploaded: () => Promise<unknown>;
  className?: string;
};

export function HubCategoryUpload({
  categoryLabel,
  accept,
  disabled,
  onUploaded,
  onFile,
  className,
}: Props) {
  const toast = useToast();
  const busy = useRef(false);
  const [progress, setProgress] = useState("");
  const [failures, setFailures] = useState<string[]>([]);
  const uploading = !!progress;
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  async function handleFiles(files: FileList | null) {
    if (busy.current || disabled || !files?.length) return;
    busy.current = true;
    const queue = Array.from(files);
    const errors: string[] = [];
    let uploaded = 0;
    setFailures([]);
    try {
      for (const [index, file] of queue.entries()) {
        setProgress(`Uploading ${index + 1} of ${queue.length}`);
        try {
          if (!file.size || file.size > PROJECT_DOCUMENT_MAX_BYTES) throw new Error("Choose a non-empty file up to 10 MB.");
          if (accept === "image/*" && !file.type.startsWith("image/")) throw new Error("Choose a photo for this category.");
          await onFile(file);
          uploaded++;
        } catch (error) {
          errors.push(file.name + " — " + (error instanceof Error ? error.message : "Upload failed"));
        }
      }
      setFailures(errors);
      if (uploaded) {
        toast.success("Uploaded", uploaded + (uploaded === 1 ? " file" : " files"));
        try { await onUploaded(); }
        catch { toast.error("Files saved", "Refresh to update the list."); }
      }
    } finally {
      busy.current = false;
      setProgress("");
    }
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-dashed p-4 transition-colors",
        dragOver
          ? "border-teal-400 bg-teal-50/50 dark:border-teal-500/50 dark:bg-teal-950/20"
          : "border-slate-200/90 bg-slate-50/40 dark:border-white/10 dark:bg-white/[0.02]",
        className
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (!disabled && !uploading) void handleFiles(e.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        aria-label={"Upload files to " + categoryLabel}
        accept={accept}
        className="sr-only"
        disabled={disabled || uploading}
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:justify-between sm:text-left">
        <div>
          <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
            Upload to {categoryLabel}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
            Choose or drop {accept === "image/*" ? "photos" : "photos or documents"} · 10 MB per file
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="gap-1.5 shrink-0"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <Upload className="h-3.5 w-3.5" aria-hidden />
          )}
          {uploading ? progress : "Choose files"}
        </Button>
      </div>
      {failures.length > 0 && <ul role="alert" className="mt-2 text-xs text-rose-700">{failures.map((message, index) => <li key={index}>{message}</li>)}</ul>}
    </div>
  );
}
