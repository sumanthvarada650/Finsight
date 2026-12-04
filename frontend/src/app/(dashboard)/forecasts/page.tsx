"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw, TrendingUp } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FinSightChartTooltip, formatCompactInrAxis } from "@/components/ui/chart-tooltip";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { formatINR } from "@/lib/utils";

interface ForecastPayload {
  current_balance: number;
  month_end_balance: number;
  horizon_days: number;
  daily_burn_rate: number;
  shortage_warning: {
    has_shortage: boolean;
    shortage_date: string | null;
    days_to_shortage: number | null;
    shortfall_amount: number;
    threshold: number;
    advice: string;
  };
  timeline: Array<{
    day: number;
    date: string;
    median_balance: number;
    upper_band: number;
    lower_band: number;
  }>;
}

export default function ForecastsPage() {
  const { activeWorkspace } = useAuth();
  const [reductionPct, setReductionPct] = React.useState(0);
  const [forecast, setForecast] = React.useState<ForecastPayload | null>(null);
  const [loading, setLoading] = React.useState(true);

  const loadForecast = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const data = await apiRequest<ForecastPayload>(
        `/api/proxy/insights/forecast?what_if_spend_reduction_pct=${reductionPct}`,
        { workspaceId: activeWorkspace.id }
      );
      setForecast(data);
    } catch {
      setForecast(null);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, reductionPct]);

  React.useEffect(() => {
    void loadForecast();
  }, [loadForecast]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-primary" />
            Cash-Flow Forecast (30-Day Horizon)
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Simulated balance projection with 90% confidence intervals and What-If spend adjustments.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadForecast()} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Current Posted Balance</p>
          <p className="text-xl font-bold font-mono">{formatINR(forecast?.current_balance ?? 0)}</p>
        </Card>
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Projected 30-Day Balance</p>
          <p className="text-xl font-bold font-mono text-primary">
            {formatINR(forecast?.month_end_balance ?? 0)}
          </p>
        </Card>
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Adjusted Daily Burn</p>
          <p className="text-xl font-bold font-mono">{formatINR(forecast?.daily_burn_rate ?? 0)} / day</p>
        </Card>
      </div>

      {/* Shortage Advisory */}
      {forecast?.shortage_warning && (
        <Card
          className={`p-4 flex items-start gap-3 text-xs ${
            forecast.shortage_warning.has_shortage ? "border-amber-500/40 bg-amber-500/10" : "border-border"
          }`}
        >
          <AlertTriangle
            className={`h-4 w-4 shrink-0 mt-0.5 ${
              forecast.shortage_warning.has_shortage ? "text-amber-400" : "text-primary"
            }`}
          />
          <p className="text-foreground leading-relaxed">{forecast.shortage_warning.advice}</p>
        </Card>
      )}

      {/* What-If Slider + Chart */}
      <Card className="p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Interactive What-If Discretionary Reduction</h2>
            <p className="text-xs text-muted-foreground">
              Adjust discretionary spend reduction: <strong className="font-mono text-primary">{reductionPct}%</strong>
            </p>
          </div>
          <input
            type="range"
            min={0}
            max={50}
            step={5}
            value={reductionPct}
            onChange={(e) => setReductionPct(Number(e.target.value))}
            aria-label="What-If spend reduction percentage"
            className="w-full sm:w-56 accent-teal-400"
          />
        </div>

        {loading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={forecast?.timeline || []}>
                <defs>
                  <linearGradient id="forecastFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--bento-chart)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--bento-chart)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.1} />
                <XAxis
                  dataKey="date"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "currentColor", fontSize: 10, opacity: 0.7 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={formatCompactInrAxis}
                  tick={{ fill: "currentColor", fontSize: 10, opacity: 0.7 }}
                />
                <Tooltip
                  cursor={{ stroke: "var(--bento-chart)", strokeWidth: 1, strokeDasharray: "3 3" }}
                  content={<FinSightChartTooltip />}
                />
                <Area
                  type="monotone"
                  dataKey="upper_band"
                  name="Upper CI"
                  stroke="#94a3b8"
                  strokeDasharray="3 3"
                  fill="none"
                />
                <Area
                  type="monotone"
                  dataKey="median_balance"
                  name="Median Projection"
                  stroke="var(--bento-chart)"
                  strokeWidth={2.5}
                  fill="url(#forecastFill)"
                />
                <Area
                  type="monotone"
                  dataKey="lower_band"
                  name="Lower CI"
                  stroke="#94a3b8"
                  strokeDasharray="3 3"
                  fill="none"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
