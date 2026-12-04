"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";

interface AnomalyItem {
  id: string;
  transaction_id: string;
  payee_merchant: string;
  category: string;
  amount: number;
  date: string;
  type: string;
  severity: string;
  z_score?: number | null;
  is_flagged: boolean;
  reason: string;
}

interface AnomalyResponse {
  workspace_id: string;
  total_scanned: number;
  anomaly_count: number;
  high_severity_count: number;
  items: AnomalyItem[];
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(val);
}

export default function UnusualSpendingPage() {
  const { activeWorkspace } = useAuth();
  const [data, setData] = React.useState<AnomalyResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [dismissingId, setDismissingId] = React.useState<string | null>(null);

  const loadAnomalies = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const res = await apiRequest<AnomalyResponse>("/api/proxy/insights/anomalies", {
        workspaceId: activeWorkspace.id,
      });
      setData(res);
    } catch {
      setData(null);
      toast.error("Failed to analyze unusual spending");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadAnomalies();
  }, [loadAnomalies]);

  const handleDismiss = async (txId: string) => {
    if (!activeWorkspace) return;
    setDismissingId(txId);
    try {
      await apiRequest(`/api/proxy/insights/anomalies/${txId}/dismiss`, {
        method: "POST",
        workspaceId: activeWorkspace.id,
      });
      toast.success("Transaction marked as verified");
      await loadAnomalies();
    } catch {
      toast.error("Unable to update alert");
    } finally {
      setDismissingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <AlertTriangle className="h-6 w-6 text-amber-500" />
            Unusual Spending Detection
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Deterministic IQR/Z-score outliers, late-night spikes (1 AM–5 AM), and near-time duplicate checks.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadAnomalies} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Rescan Ledger
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Transactions Scanned</p>
          <p className="text-2xl font-bold font-mono mt-1">{loading ? "..." : data?.total_scanned ?? 0}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Alerts Detected</p>
          <p className="text-2xl font-bold font-mono mt-1 text-amber-500">
            {loading ? "..." : data?.anomaly_count ?? 0}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">High Severity Flags</p>
          <p className="text-2xl font-bold font-mono mt-1 text-rose-500">
            {loading ? "..." : data?.high_severity_count ?? 0}
          </p>
        </Card>
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="h-24 rounded-xl bg-secondary animate-pulse" />
          <div className="h-24 rounded-xl bg-secondary animate-pulse" />
        </div>
      ) : !data || data.items.length === 0 ? (
        <Card className="p-8 text-center space-y-2 border-dashed">
          <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
          <p className="text-sm font-semibold">No unusual spending detected</p>
          <p className="text-xs text-muted-foreground">
            All scanned ledger transactions fall within normal statistical bounds and activity windows.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.items.map((item) => (
            <Card key={item.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldAlert
                    className={`h-4 w-4 ${item.severity === "high" ? "text-rose-500" : "text-amber-500"}`}
                  />
                  <span className="font-semibold text-sm">{item.payee_merchant}</span>
                  <Badge variant={item.severity === "high" ? "destructive" : "warning"}>
                    {item.type.replace("_", " ")}
                  </Badge>
                  <Badge variant="outline" className="text-[11px]">
                    {item.category}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{item.reason}</p>
                <p className="text-[11px] font-mono text-muted-foreground">
                  Date: {item.date.slice(0, 10)}
                  {item.z_score != null ? ` • Z-Score: ${item.z_score}` : ""}
                </p>
              </div>
              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                <span className="text-base font-bold font-mono">{formatInr(item.amount)}</span>
                {item.is_flagged && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDismiss(item.transaction_id)}
                    disabled={dismissingId === item.transaction_id}
                  >
                    {dismissingId === item.transaction_id ? "Updating..." : "Mark Safe"}
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
