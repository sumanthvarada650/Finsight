"use client";

import * as React from "react";
import { Activity, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FinSightChartTooltip, formatCompactInrAxis } from "@/components/ui/chart-tooltip";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface CashflowHorizon {
  horizon_days: number;
  opening_balance: number;
  expected_inflows: number;
  expected_outflows: number;
  projected_balance: number;
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(val);
}

export default function BusinessCashFlowPage() {
  const { activeWorkspace } = useAuth();
  const [horizons, setHorizons] = React.useState<CashflowHorizon[]>([]);
  const [loading, setLoading] = React.useState(true);

  const loadProjection = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "business") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await apiRequest<CashflowHorizon[]>("/api/proxy/business/cashflow-projection", {
        workspaceId: activeWorkspace.id,
      });
      setHorizons(Array.isArray(list) ? list : []);
    } catch {
      setHorizons([]);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadProjection();
  }, [loadProjection]);

  if (activeWorkspace && activeWorkspace.workspace_type !== "business") {
    return (
      <WorkspaceRestrictedCard
        activeWorkspace={activeWorkspace}
        requiredType="business"
        moduleName="Business Cash-Flow Forecast"
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Activity className="h-6 w-6 text-amber-500" />
            30 / 60 / 90-Day Cash Flow
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Projected working capital from settled cash balances plus open receivable and payable due dates.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadProjection} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {horizons.map((h) => (
          <Card key={h.horizon_days} className="p-5 space-y-2">
            <p className="text-xs text-muted-foreground">{h.horizon_days}-Day Projected Cash</p>
            <p className="text-2xl font-bold font-mono">{formatInr(h.projected_balance)}</p>
            <p className="text-[11px] text-muted-foreground">
              Inflows: +{formatInr(h.expected_inflows)} • Outflows: -{formatInr(h.expected_outflows)}
            </p>
          </Card>
        ))}
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Horizon Comparison</h2>
        {loading ? (
          <div className="h-64 rounded-lg bg-secondary animate-pulse" />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={horizons.map((h) => ({ ...h, label: `${h.horizon_days} Days` }))} margin={{ top: 12, right: 12, left: 4, bottom: 0 }} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.12} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "currentColor", fontSize: 11, opacity: 0.7 }} />
                <YAxis axisLine={false} tickLine={false} width={56} tickFormatter={formatCompactInrAxis} tick={{ fill: "currentColor", fontSize: 11, opacity: 0.7 }} />
                <Tooltip cursor={{ fill: "rgba(148, 163, 184, 0.08)" }} content={<FinSightChartTooltip />} />
                <Bar dataKey="expected_inflows" name="Receivable Inflows" fill="#0d9488" maxBarSize={40} radius={[6, 6, 0, 0]} />
                <Bar dataKey="expected_outflows" name="Payable Outflows" fill="#e11d48" maxBarSize={40} radius={[6, 6, 0, 0]} />
                <Bar dataKey="projected_balance" name="Projected Cash" fill="#14b8a6" maxBarSize={40} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
