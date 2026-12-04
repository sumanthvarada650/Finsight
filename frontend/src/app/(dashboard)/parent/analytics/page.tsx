"use client";

import * as React from "react";
import { BarChart3, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BudgetBar } from "@/components/ui/budget-bar";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface MinorAnalyticsItem {
  minor_workspace_id: string;
  minor_name: string;
  spent: number;
  monthly_limit: number;
  utilization_pct: number;
  tx_count: number;
}

interface ParentAnalyticsResponse {
  linked_minors_count: number;
  total_spent: number;
  total_monthly_limit: number;
  items: MinorAnalyticsItem[];
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(val);
}

export default function ParentAnalyticsPage() {
  const { activeWorkspace } = useAuth();
  const [data, setData] = React.useState<ParentAnalyticsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  const loadAnalytics = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "parent") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<ParentAnalyticsResponse>(
        `/api/proxy/workspaces/${activeWorkspace.id}/parent/analytics`,
        { workspaceId: activeWorkspace.id }
      );
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (activeWorkspace && activeWorkspace.workspace_type !== "parent") {
    return (
      <WorkspaceRestrictedCard
        activeWorkspace={activeWorkspace}
        requiredType="parent"
        moduleName="Parent Spending Analytics"
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-primary" />
            Minor Spending Analytics
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Consolidated spending and monthly limit utilization strictly across active parent-minor links.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadAnalytics} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Linked Minors</p>
          <p className="text-2xl font-bold font-mono mt-1">{loading ? "..." : data?.linked_minors_count ?? 0}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Combined Spent</p>
          <p className="text-2xl font-bold font-mono mt-1">{loading ? "..." : formatInr(data?.total_spent ?? 0)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Combined Monthly Cap</p>
          <p className="text-2xl font-bold font-mono mt-1">
            {loading ? "..." : formatInr(data?.total_monthly_limit ?? 0)}
          </p>
        </Card>
      </div>

      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold">Utilization by Linked Minor</h2>
        {loading ? (
          <div className="h-24 rounded-lg bg-secondary animate-pulse" />
        ) : !data || data.items.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No active minor workspace links found yet.</p>
        ) : (
          <div className="space-y-4">
            {data.items.map((item) => (
              <div key={item.minor_workspace_id} className="space-y-1">
                <BudgetBar
                  category={`${item.minor_name} (${item.tx_count} txns)`}
                  spent={item.spent}
                  allocated={Math.max(1, item.monthly_limit)}
                  showDetails
                />
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
