"use client";

import * as React from "react";
import { Plus, RefreshCw, Target, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/components/providers/auth-provider";
import { ApiError, apiRequest } from "@/lib/api";
import { formatINR } from "@/lib/utils";

interface GoalItem {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  remaining_amount: number;
  progress_percentage: number;
  target_date: string;
  days_remaining: number;
  monthly_needed: number;
  is_achieved: boolean;
}

export default function GoalsPage() {
  const { activeWorkspace } = useAuth();
  const [goals, setGoals] = React.useState<GoalItem[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [name, setName] = React.useState("");
  const [targetAmount, setTargetAmount] = React.useState("");
  const [targetDate, setTargetDate] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  const [contribAmounts, setContribAmounts] = React.useState<Record<string, string>>({});
  const [contributingId, setContributingId] = React.useState<string | null>(null);

  const loadGoals = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const list = await apiRequest<GoalItem[]>("/api/proxy/budgets/goals", {
        workspaceId: activeWorkspace.id,
      });
      setGoals(Array.isArray(list) ? list : []);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Failed to load goals");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    void loadGoals();
  }, [loadGoals]);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    const amt = Number(targetAmount);
    if (name.trim().length < 2 || Number.isNaN(amt) || amt <= 0) {
      toast.error("Enter a valid goal name and positive target amount.");
      return;
    }
    setCreating(true);
    try {
      await apiRequest("/api/proxy/budgets/goals", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({
          name: name.trim(),
          target_amount: amt,
          current_amount: 0,
          target_date: targetDate || new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
        }),
      });
      setName("");
      setTargetAmount("");
      setTargetDate("");
      toast.success("Savings goal created");
      await loadGoals();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Could not create goal");
    } finally {
      setCreating(false);
    }
  };

  const handleContribute = async (goalId: string) => {
    if (!activeWorkspace) return;
    const amt = Number(contribAmounts[goalId] || 0);
    if (Number.isNaN(amt) || amt <= 0) {
      toast.error("Enter a positive contribution amount.");
      return;
    }
    setContributingId(goalId);
    try {
      await apiRequest(`/api/proxy/budgets/goals/${encodeURIComponent(goalId)}/contribute`, {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({ amount: amt }),
      });
      setContribAmounts((prev) => ({ ...prev, [goalId]: "" }));
      toast.success("Contribution added to goal");
      await loadGoals();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Could not contribute");
    } finally {
      setContributingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Target className="h-6 w-6 text-primary" />
            Financial &amp; Savings Goals
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track savings targets and required monthly pacing inside <strong>{activeWorkspace?.name}</strong>.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadGoals()} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* Create Goal Form */}
      <Card className="p-5">
        <form onSubmit={handleCreateGoal} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div className="space-y-1 text-xs">
            <label className="font-semibold">Goal Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter goal name"
              required
            />
          </div>
          <div className="space-y-1 text-xs">
            <label className="font-semibold">Target Amount (₹)</label>
            <Input
              type="number"
              min={1}
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder="Enter target amount"
              required
            />
          </div>
          <div className="space-y-1 text-xs">
            <label className="font-semibold">Target Date</label>
            <Input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={creating} className="gap-1.5">
            <Plus className="h-4 w-4" />
            {creating ? "Creating..." : "Create Goal"}
          </Button>
        </form>
      </Card>

      {/* Goals List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      ) : goals.length === 0 ? (
        <Card className="p-8 text-center space-y-2 border-dashed">
          <Target className="h-8 w-8 text-primary mx-auto opacity-80" />
          <p className="text-sm font-semibold">No savings goals yet</p>
          <p className="text-xs text-muted-foreground">
            Create your first savings target above to track progress and monthly pacing.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => (
            <Card key={g.id} className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base flex items-center gap-1.5">
                    {g.name}
                    {g.is_achieved && <CheckCircle2 className="h-4 w-4 text-primary" aria-label="Achieved" />}
                  </h2>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    Target date: {g.target_date} &bull; {g.days_remaining}d left
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-primary">
                  {g.progress_percentage.toFixed(1)}%
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-mono tabular-nums">
                  <span>{formatINR(g.current_amount)} saved</span>
                  <span className="text-muted-foreground">of {formatINR(g.target_amount)}</span>
                </div>
                <Progress value={g.progress_percentage} />
                <p className="text-[11px] text-muted-foreground">
                  Required pace: <strong className="text-foreground">{formatINR(g.monthly_needed)}/mo</strong> &bull; Remaining: {formatINR(g.remaining_amount)}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-border/70">
                <Input
                  type="number"
                  min={1}
                  placeholder="Enter contribution ₹"
                  value={contribAmounts[g.id] || ""}
                  onChange={(e) =>
                    setContribAmounts((prev) => ({ ...prev, [g.id]: e.target.value }))
                  }
                  className="h-8 text-xs font-mono"
                />
                <Button
                  size="xs"
                  disabled={contributingId === g.id}
                  onClick={() => void handleContribute(g.id)}
                  className="shrink-0"
                >
                  {contributingId === g.id ? "Adding..." : "Contribute"}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
