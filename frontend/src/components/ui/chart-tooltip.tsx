"use client";

import * as React from "react";
import { formatINR } from "@/lib/utils";

interface TooltipEntry {
  name?: string;
  value?: number | string;
  color?: string;
}

export function FinSightChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="min-w-[165px] rounded-xl border border-border bg-popover px-3.5 py-2.5 text-xs text-popover-foreground shadow-lg">
      {label !== undefined && (
        <p className="mb-1.5 font-mono text-[11px] font-semibold text-muted-foreground">{String(label)}</p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name ?? idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || "#14b8a6" }}
              />
              {entry.name}
            </span>
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {formatINR(Number(entry.value || 0))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function formatCompactInrAxis(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(0)}K`;
  return `${sign}₹${abs}`;
}
