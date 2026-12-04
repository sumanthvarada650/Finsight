"use client";

import * as React from "react";
import { Calculator, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface ProfitLossResponse {
  gross_sales: number;
  gst_collected: number;
  cogs: number;
  operating_expenses: number;
  gross_profit: number;
  net_profit: number;
  gross_margin_pct: number;
  net_margin_pct: number;
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(val);
}

export default function BusinessProfitLossPage() {
  const { activeWorkspace } = useAuth();
  const [pl, setPl] = React.useState<ProfitLossResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  const loadPL = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "business") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<ProfitLossResponse>("/api/proxy/business/profit-loss", {
        workspaceId: activeWorkspace.id,
      });
      setPl(res);
    } catch {
      setPl(null);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadPL();
  }, [loadPL]);

  if (activeWorkspace && activeWorkspace.workspace_type !== "business") {
    return (
      <WorkspaceRestrictedCard
        activeWorkspace={activeWorkspace}
        requiredType="business"
        moduleName="Profit & Loss Statement"
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Calculator className="h-6 w-6 text-amber-500" />
            Profit &amp; Loss Statement
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Deterministic integer-minor P&amp;L across POS sales, paid invoices, COGS, and operating expenses.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadPL} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Gross Revenue (Excl. GST)</p>
          <p className="text-2xl font-bold font-mono mt-1">{loading ? "..." : formatInr(pl?.gross_sales ?? 0)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">COGS</p>
          <p className="text-2xl font-bold font-mono mt-1">{loading ? "..." : formatInr(pl?.cogs ?? 0)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Gross Margin</p>
          <p className="text-2xl font-bold font-mono mt-1">{loading ? "..." : `${pl?.gross_margin_pct ?? 0}%`}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Net Profit ({pl?.net_margin_pct ?? 0}%)</p>
          <p className="text-2xl font-bold font-mono mt-1 text-emerald-500">
            {loading ? "..." : formatInr(pl?.net_profit ?? 0)}
          </p>
        </Card>
      </div>

      {pl && (
        <Card className="p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold">Line Item Breakdown</h2>
          <div className="divide-y divide-border">
            <div className="py-2.5 flex justify-between">
              <span>Gross Sales Revenue</span>
              <span className="font-mono font-medium">{formatInr(pl.gross_sales)}</span>
            </div>
            <div className="py-2.5 flex justify-between text-muted-foreground">
              <span>GST Collected (Liability)</span>
              <span className="font-mono">{formatInr(pl.gst_collected)}</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span>Cost of Goods Sold (COGS)</span>
              <span className="font-mono">- {formatInr(pl.cogs)}</span>
            </div>
            <div className="py-2.5 flex justify-between font-medium">
              <span>Gross Profit</span>
              <span className="font-mono">{formatInr(pl.gross_profit)}</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span>Operating Expenses &amp; Payables</span>
              <span className="font-mono">- {formatInr(pl.operating_expenses)}</span>
            </div>
            <div className="py-3 flex justify-between text-sm font-bold">
              <span>Net Profit / (Loss)</span>
              <span className="font-mono text-emerald-500">{formatInr(pl.net_profit)}</span>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
