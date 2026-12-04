"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, HeartPulse, Lightbulb, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";

interface RecommendationItem {
  id: string;
  priority: "high" | "medium" | "low";
  title: string;
  summary: string;
  action_href: string;
  action_label: string;
}

interface RecommendationsResponse {
  workspace_id: string;
  workspace_type: string;
  health_score: number;
  metrics: {
    total_balance: number;
    inflow_30d: number;
    outflow_30d: number;
    savings_rate_pct: number;
    daily_burn: number;
    runway_days: number;
  };
  items: RecommendationItem[];
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(val);
}

export default function RecommendationsPage() {
  const { activeWorkspace } = useAuth();
  const [data, setData] = React.useState<RecommendationsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  const loadRecommendations = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const res = await apiRequest<RecommendationsResponse>("/api/proxy/insights/recommendations", {
        workspaceId: activeWorkspace.id,
      });
      setData(res);
    } catch {
      setData(null);
      toast.error("Failed to compute recommendations");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Lightbulb className="h-6 w-6 text-amber-500" />
            Recommendations & Health Score
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Deterministic coaching grounded in exact workspace inflows, spend concentration, and runway days.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadRecommendations} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh Score
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <HeartPulse className="h-3.5 w-3.5 text-primary" /> Health Score
          </p>
          <p className="text-2xl font-bold font-mono mt-1">
            {loading ? "..." : `${data?.health_score ?? 0} / 100`}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">30-Day Savings Rate</p>
          <p className="text-2xl font-bold font-mono mt-1">
            {loading ? "..." : `${data?.metrics.savings_rate_pct ?? 0}%`}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Avg Daily Burn</p>
          <p className="text-2xl font-bold font-mono mt-1">
            {loading ? "..." : formatInr(data?.metrics.daily_burn ?? 0)}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Estimated Cash Runway</p>
          <p className="text-2xl font-bold font-mono mt-1">
            {loading ? "..." : `${data?.metrics.runway_days ?? 0} days`}
          </p>
        </Card>
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="h-24 rounded-xl bg-secondary animate-pulse" />
          <div className="h-24 rounded-xl bg-secondary animate-pulse" />
        </div>
      ) : (
        <div className="space-y-3">
          {(data?.items || []).map((rec) => (
            <Card key={rec.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      rec.priority === "high"
                        ? "destructive"
                        : rec.priority === "medium"
                        ? "warning"
                        : "outline"
                    }
                  >
                    {rec.priority} priority
                  </Badge>
                  <h2 className="font-semibold text-sm">{rec.title}</h2>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{rec.summary}</p>
              </div>
              <Link href={rec.action_href} className="shrink-0">
                <Button size="sm" variant="outline" className="gap-1.5">
                  {rec.action_label} <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
