"use client";

import { useEffect, useMemo, useState } from "react";
import { splitBilingualSummary } from "../lib/summary";

export function BilingualSummary({
  summary,
  className = "",
  onVisibleChange,
  size = "sm",
}: {
  summary: string;
  className?: string;
  onVisibleChange?: (text: string) => void;
  size?: "sm" | "md";
}) {
  const parts = useMemo(() => splitBilingualSummary(summary), [summary]);
  const [tab, setTab] = useState<"english" | "bengali">("english");

  useEffect(() => {
    setTab("english");
  }, [summary]);

  const visible = parts ? (tab === "english" ? parts.english : parts.bengali) : summary;

  useEffect(() => {
    onVisibleChange?.(visible);
  }, [onVisibleChange, visible]);

  const tabClass = size === "md" ? "px-4 py-2 text-xs" : "px-3 py-1.5 text-xs";

  return (
    <div className="flex flex-col gap-3">
      {parts && (
        <div
          role="tablist"
          aria-label="Summary language"
          className="inline-flex items-center gap-1 self-start rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-1 no-print"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "english"}
            onClick={() => setTab("english")}
            className={`${tabClass} rounded-lg font-semibold transition-colors ${
              tab === "english"
                ? "bg-cyan-400 text-slate-950 shadow-sm"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            English
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "bengali"}
            onClick={() => setTab("bengali")}
            className={`${tabClass} rounded-lg font-semibold transition-colors ${
              tab === "bengali"
                ? "bg-cyan-400 text-slate-950 shadow-sm"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span lang="bn">বাংলা</span>
          </button>
        </div>
      )}
      <div lang={parts && tab === "bengali" ? "bn" : undefined} className={className}>
        {visible}
      </div>
    </div>
  );
}
