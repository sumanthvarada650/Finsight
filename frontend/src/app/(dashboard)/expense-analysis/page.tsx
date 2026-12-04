"use client";

import * as React from "react";
import { BarChart3, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { formatINR } from "@/lib/utils";

interface CategorySlice {
  name: string;
  amount: number;
  percentage: number;
}

interface MerchantSlice {
  merchant: string;
  amount: number;
  percentage: number;
}

interface MonthlyBar {
  label: string;
  income: number;
  expense: number;
  net: number;
}

export default function ExpenseAnalysisPage() {
  const { activeWorkspace } = useAuth();
  const [days, setDays] = React.useState<30 | 90>(30);
  const [totalSpent, setTotalSpent] = React.useState(0);
  const [categories, setCategories] = React.useState<CategorySlice[]>([]);
  const [merchants, setMerchants] = React.useState<MerchantSlice[]>([]);
  const [monthly, setMonthly] = React.useState<MonthlyBar[]>([]);
  const [loading, setLoading] = React.useState(true);

  const loadData = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const [where, bars] = await Promise.all([
        apiRequest<{
          total_spent: number;
          categories: CategorySlice[];
          top_merchants: MerchantSlice[];
        }>(`/api/proxy/dashboard/where-money-went?days=${days}`, {
          workspaceId: activeWorkspace.id,
        }),
        apiRequest<MonthlyBar[]>("/api/proxy/dashboard/income-vs-expense?months=6", {
          workspaceId: activeWorkspace.id,
        }),
      ]);
      setTotalSpent(where.total_spent || 0);
      setCategories(Array.isArray(where.categories) ? where.categories : []);
      setMerchants(Array.isArray(where.top_merchants) ? where.top_merchants : []);
      setMonthly(Array.isArray(bars) ? bars : []);
    } catch {
      setCategories([]);
      setMerchants([]);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, days]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-primary" />
            Expense &amp; Cash-Flow Analysis
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Where your money went across categories and top merchants in <strong>{activeWorkspace?.name}</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-border bg-card p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setDays(30)}
              className={`px-2.5 py-1 rounded-md font-medium ${
                days === 30 ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              30 Days
            </button>
            <button
              type="button"
              onClick={() => setDays(90)}
              className={`px-2.5 py-1 rounded-md font-medium ${
                days === 90 ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              90 Days
            </button>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {/* 6-Month Income vs Expense Chart */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">6-Month Income vs Expense</h2>
          <span className="text-xs font-mono text-muted-foreground">
            {days}-day total spent: <strong className="text-foreground">{formatINR(totalSpent)}</strong>
          </span>
        </div>
        {loading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.1} />
                <XAxis dataKey="label" tick={{ fill: "currentColor", fontSize: 11, opacity: 0.7 }} />
                <YAxis tick={{ fill: "currentColor", fontSize: 11, opacity: 0.7 }} />
                <Tooltip
                  formatter={(value) => formatINR(Number(value || 0))}
                  contentStyle={{
                    backgroundColor: "hsl(var(--popover))",
                    borderColor: "hsl(var(--border))",
                    borderRadius: "0.75rem",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="income" name="Income" fill="#14B8A6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expense" name="Expense" fill="#F43F5E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Category Breakdown */}
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold">Category Share ({days}d)</h2>
          {categories.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">
              No expense transactions recorded in this window.
            </p>
          ) : (
            <div className="space-y-3">
              {categories.map((cat) => (
                <div key={cat.name} className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{cat.name}</span>
                    <span className="font-mono">
                      {formatINR(cat.amount)} ({cat.percentage}%)
                    </span>
                  </div>
                  <Progress value={cat.percentage} />
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Top Merchants */}
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold">Top Merchants ({days}d)</h2>
          {merchants.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">
              No merchant spend recorded in this window.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {merchants.map((m) => (
                <div key={m.merchant} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="font-medium truncate pr-4">{m.merchant}</span>
                  <span className="font-mono shrink-0">
                    {formatINR(m.amount)} <span className="text-muted-foreground">({m.percentage}%)</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
