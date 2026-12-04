"use client";

import * as React from "react";
import { PieChart, RefreshCw, Sparkles, SlidersHorizontal, Check } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BudgetBar } from "@/components/ui/budget-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/components/providers/auth-provider";
import { ApiError, apiRequest } from "@/lib/api";
import { formatINR } from "@/lib/utils";

interface BudgetItem {
  category_id: string;
  category_name: string;
  monthly_limit: number;
  current_spent: number;
  remaining: number;
  percentage_used: number;
  status: string;
}

interface BudgetSummary {
  total_budgeted: number;
  total_spent: number;
  total_remaining: number;
  overall_percentage: number;
}

interface BudgetSuggestion {
  category_name: string;
  monthly_average_spent: number;
  suggested_budget: number;
  buffer_rationale: string;
}

export default function BudgetsPage() {
  const { activeWorkspace } = useAuth();
  const [items, setItems] = React.useState<BudgetItem[]>([]);
  const [summary, setSummary] = React.useState<BudgetSummary | null>(null);
  const [suggestions, setSuggestions] = React.useState<BudgetSuggestion[]>([]);
  const [editingCatId, setEditingCatId] = React.useState<string | null>(null);
  const [limitInput, setLimitInput] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  const loadBudgets = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const [res, sugg] = await Promise.all([
        apiRequest<{ items: BudgetItem[]; summary: BudgetSummary }>("/api/proxy/budgets/", {
          workspaceId: activeWorkspace.id,
        }),
        apiRequest<BudgetSuggestion[]>("/api/proxy/budgets/suggestions", {
          workspaceId: activeWorkspace.id,
        }).catch(() => []),
      ]);
      setItems(Array.isArray(res.items) ? res.items : []);
      setSummary(res.summary || null);
      setSuggestions(Array.isArray(sugg) ? sugg : []);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Failed to load budgets");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    void loadBudgets();
  }, [loadBudgets]);

  const handleSaveLimit = async (categoryId: string, amountRupees: number) => {
    if (!activeWorkspace || Number.isNaN(amountRupees) || amountRupees < 0) {
      toast.error("Enter a valid non-negative budget amount.");
      return;
    }
    setSaving(true);
    try {
      await apiRequest("/api/proxy/budgets/", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({
          category_id: categoryId,
          monthly_limit: amountRupees,
          alert_threshold_80: true,
          alert_threshold_100: true,
        }),
      });
      setEditingCatId(null);
      toast.success("Monthly budget updated");
      await loadBudgets();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Could not update budget");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <PieChart className="h-6 w-6 text-primary" />
            Monthly Category Budgets
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track category limits and 80% / 100% spend alerts for <strong>{activeWorkspace?.name}</strong>.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadBudgets()} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Total Budgeted</p>
          <p className="text-xl font-bold font-mono tabular-nums">
            {formatINR(summary?.total_budgeted ?? 0)}
          </p>
        </Card>
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Spent This Month</p>
          <p className="text-xl font-bold font-mono tabular-nums">
            {formatINR(summary?.total_spent ?? 0)}
          </p>
        </Card>
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Remaining</p>
          <p className="text-xl font-bold font-mono tabular-nums text-primary">
            {formatINR(summary?.total_remaining ?? 0)}
          </p>
        </Card>
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Overall Usage</p>
          <p className="text-xl font-bold font-mono tabular-nums">
            {(summary?.overall_percentage ?? 0).toFixed(1)}%
          </p>
        </Card>
      </div>

      {/* Category Budgets List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => {
            const isEditing = editingCatId === item.category_id;
            return (
              <Card key={item.category_id} className="p-5 space-y-3">
                <BudgetBar
                  category={item.category_name}
                  spent={item.current_spent}
                  allocated={item.monthly_limit}
                />
                <div className="pt-2 border-t border-border/70 flex items-center justify-between gap-2">
                  {isEditing ? (
                    <div className="flex items-center gap-2 w-full">
                      <Input
                        type="number"
                        min={0}
                        value={limitInput}
                        onChange={(e) => setLimitInput(e.target.value)}
                        placeholder="Enter monthly limit"
                        className="h-8 text-xs font-mono"
                      />
                      <Button
                        size="xs"
                        disabled={saving}
                        onClick={() => void handleSaveLimit(item.category_id, Number(limitInput))}
                        className="gap-1 shrink-0"
                      >
                        <Check className="h-3 w-3" /> Save
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setEditingCatId(null)}
                        className="shrink-0"
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(item.category_id);
                        setLimitInput(String(item.monthly_limit));
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" /> Adjust Monthly Limit
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Adaptive Suggestions */}
      {suggestions.length > 0 && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Adaptive Budget Suggestions (90-Day Baseline + 10%)</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {suggestions.map((s) => {
              const matched = items.find((i) => i.category_name === s.category_name);
              return (
                <div key={s.category_name} className="rounded-xl border border-border p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-semibold">
                    <span>{s.category_name}</span>
                    <span className="font-mono text-primary">{formatINR(s.suggested_budget)}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Avg monthly spend: {formatINR(s.monthly_average_spent)}
                  </p>
                  {matched && (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={saving}
                      onClick={() => void handleSaveLimit(matched.category_id, s.suggested_budget)}
                      className="w-full"
                    >
                      Apply Suggested Limit
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
