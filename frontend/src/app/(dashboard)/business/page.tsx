"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Building2, Package, RefreshCw, Wallet } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest, workspaceApi, type WorkspaceAccount } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface BusinessOverviewResponse {
  workspace_id: string;
  business_name: string;
  kpis: {
    monthly_sales_minor: number;
    monthly_expenses_minor: number;
    net_profit_minor: number;
    pending_receivables_minor: number;
    pending_payables_minor: number;
    inventory_value_minor: number;
    low_stock_count: number;
    party_count: number;
    invoice_count: number;
    sales_count: number;
  };
}

function formatInrMinor(minor: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(
    minor / 100
  );
}

export default function BusinessDashboardPage() {
  const { activeWorkspace } = useAuth();
  const [accounts, setAccounts] = React.useState<WorkspaceAccount[]>([]);
  const [overview, setOverview] = React.useState<BusinessOverviewResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  const loadData = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "business") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [accs, ov] = await Promise.all([
        workspaceApi.getAccounts(activeWorkspace.id),
        apiRequest<BusinessOverviewResponse>("/api/proxy/business/overview", {
          workspaceId: activeWorkspace.id,
        }),
      ]);
      setAccounts(Array.isArray(accs) ? accs : []);
      setOverview(ov);
    } catch {
      setOverview(null);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  if (activeWorkspace && activeWorkspace.workspace_type !== "business") {
    return (
      <WorkspaceRestrictedCard
        activeWorkspace={activeWorkspace}
        requiredType="business"
        moduleName="Business Finance Overview"
      />
    );
  }

  const totalMinor = accounts.reduce((sum, a) => sum + (a.available_balance_minor || 0), 0);
  const kpis = overview?.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Building2 className="h-6 w-6 text-amber-500" />
            Business Finance Overview
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Live isolated ERP ledger for <strong>{activeWorkspace?.name ?? "Business"}</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Link href="/accounts">
            <Button size="sm" className="gap-1.5">
              <Wallet className="h-3.5 w-3.5" /> Accounts
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Business Cash</p>
          <p className="text-2xl font-bold font-mono mt-1">{loading ? "..." : formatInrMinor(totalMinor)}</p>
          <p className="text-[11px] text-muted-foreground mt-1">{accounts.length} account(s)</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Recorded Sales ({kpis?.sales_count ?? 0})</p>
          <p className="text-2xl font-bold font-mono mt-1 text-emerald-500">
            {loading ? "..." : formatInrMinor(kpis?.monthly_sales_minor ?? 0)}
          </p>
          <Link href="/business/sales" className="text-xs text-primary inline-flex items-center gap-1 mt-1 hover:underline">
            Manage Sales <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Net Profit</p>
          <p className="text-2xl font-bold font-mono mt-1">
            {loading ? "..." : formatInrMinor(kpis?.net_profit_minor ?? 0)}
          </p>
          <Link href="/business/profit-loss" className="text-xs text-primary inline-flex items-center gap-1 mt-1 hover:underline">
            View P&amp;L <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Package className="h-3.5 w-3.5" /> Inventory Valuation
          </p>
          <p className="text-2xl font-bold font-mono mt-1">
            {loading ? "..." : formatInrMinor(kpis?.inventory_value_minor ?? 0)}
          </p>
          <Link href="/business/inventory" className="text-xs text-primary inline-flex items-center gap-1 mt-1 hover:underline">
            {kpis?.low_stock_count ?? 0} low stock alert(s) <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 space-y-2">
          <p className="text-xs text-muted-foreground">Pending Receivables (Udhar)</p>
          <p className="text-xl font-bold font-mono">{loading ? "..." : formatInrMinor(kpis?.pending_receivables_minor ?? 0)}</p>
          <Link href="/business/invoices" className="text-xs text-primary inline-flex items-center gap-1 hover:underline">
            Invoices &amp; GST Export <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>
        <Card className="p-5 space-y-2">
          <p className="text-xs text-muted-foreground">Pending Payables</p>
          <p className="text-xl font-bold font-mono">{loading ? "..." : formatInrMinor(kpis?.pending_payables_minor ?? 0)}</p>
          <Link href="/business/customers" className="text-xs text-primary inline-flex items-center gap-1 hover:underline">
            {kpis?.party_count ?? 0} Customers &amp; Suppliers <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>
        <Card className="p-5 space-y-2">
          <p className="text-xs text-muted-foreground">Working Capital Forecast</p>
          <p className="text-sm font-medium mt-1">30 / 60 / 90-day receivables &amp; payables outlook</p>
          <Link href="/business/cash-flow" className="text-xs text-primary inline-flex items-center gap-1 hover:underline">
            Open Cash-Flow Forecast <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>
      </div>
    </div>
  );
}
