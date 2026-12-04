"use client";

import * as React from "react";
import { FlaskConical, Plus, RefreshCw, Tags, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/providers/auth-provider";
import { ApiError, apiRequest } from "@/lib/api";

interface CategoryRow {
  id: string;
  name: string;
  is_income: boolean;
  is_system: boolean;
}

interface RuleRow {
  id: string;
  match_pattern: string;
  match_type: string;
  category_id: string;
  category_name: string;
  priority: number;
}

export default function CategoriesPage() {
  const { activeWorkspace } = useAuth();
  const [categories, setCategories] = React.useState<CategoryRow[]>([]);
  const [rules, setRules] = React.useState<RuleRow[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [pattern, setPattern] = React.useState("");
  const [ruleCatId, setRuleCatId] = React.useState("");
  const [creatingRule, setCreatingRule] = React.useState(false);

  const [testPayee, setTestPayee] = React.useState("");
  const [testResult, setTestResult] = React.useState<{
    category?: string;
    confidence?: number;
    source?: string;
  } | null>(null);

  const load = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const [cats, ruleList] = await Promise.all([
        apiRequest<CategoryRow[]>("/api/proxy/categories/", {
          workspaceId: activeWorkspace.id,
        }),
        apiRequest<RuleRow[]>("/api/proxy/categories/rules", {
          workspaceId: activeWorkspace.id,
        }).catch(() => []),
      ]);
      const validCats = Array.isArray(cats) ? cats : [];
      setCategories(validCats);
      if (validCats.length > 0 && !ruleCatId) {
        setRuleCatId(validCats[0].id);
      }
      setRules(Array.isArray(ruleList) ? ruleList : []);
    } catch {
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, ruleCatId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !pattern.trim() || !ruleCatId) return;
    setCreatingRule(true);
    try {
      await apiRequest("/api/proxy/categories/rules", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({
          match_pattern: pattern.trim(),
          match_type: "contains",
          category_id: ruleCatId,
          priority: 1,
        }),
      });
      setPattern("");
      toast.success("Merchant classification rule created");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Could not create rule");
    } finally {
      setCreatingRule(false);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!activeWorkspace) return;
    try {
      await apiRequest(`/api/proxy/categories/rules/${encodeURIComponent(ruleId)}`, {
        method: "DELETE",
        workspaceId: activeWorkspace.id,
      });
      toast.success("Rule removed");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Could not delete rule");
    }
  };

  const handleTestRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !testPayee.trim()) return;
    try {
      const res = await apiRequest<{
        category?: string;
        confidence?: number;
        source?: string;
      }>("/api/proxy/categories/test-rule", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({ payee_merchant: testPayee.trim() }),
      });
      setTestResult(res);
    } catch {
      toast.error("Classification test failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Tags className="h-6 w-6 text-primary" />
            Categories &amp; Classification Rules
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage workspace categories, custom merchant rules, and test classification for{" "}
            <strong>{activeWorkspace?.name}</strong>.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* Add Rule + Test Bench */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold">Add Merchant Rule</h2>
          <form onSubmit={handleCreateRule} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="Enter merchant keyword"
                required
              />
              <select
                value={ruleCatId}
                onChange={(e) => setRuleCatId(e.target.value)}
                aria-label="Target category"
                className="h-9 rounded-lg border border-input bg-background px-3 text-xs outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" size="sm" disabled={creatingRule} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" />
              {creatingRule ? "Saving..." : "Save Rule"}
            </Button>
          </form>
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold flex items-center gap-1.5">
            <FlaskConical className="h-4 w-4 text-primary" />
            Rule &amp; Classifier Test Bench
          </h2>
          <form onSubmit={handleTestRule} className="flex items-center gap-2">
            <Input
              value={testPayee}
              onChange={(e) => setTestPayee(e.target.value)}
              placeholder="Enter payee or description to test"
            />
            <Button type="submit" size="sm" variant="outline">
              Test
            </Button>
          </form>
          {testResult && (
            <div className="rounded-lg border border-border bg-secondary/50 p-3 text-xs flex items-center justify-between">
              <span>
                Predicted: <strong className="text-primary">{testResult.category || "Other"}</strong>
              </span>
              <span className="font-mono text-muted-foreground">
                {testResult.source || "ml"} &bull; {Math.round((testResult.confidence || 0) * 100)}%
              </span>
            </div>
          )}
        </Card>
      </div>

      {/* Saved Rules */}
      {rules.length > 0 && (
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold">Custom Merchant Rules ({rules.length})</h2>
          <div className="divide-y divide-border">
            {rules.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-mono font-semibold">{r.match_pattern}</span>
                  <span className="text-muted-foreground"> &rarr; {r.category_name}</span>
                </div>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Delete rule"
                  onClick={() => void handleDeleteRule(r.id)}
                  className="text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Categories List */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {categories.map((cat) => (
          <Card key={cat.id} className="p-4 flex items-center justify-between">
            <span className="text-xs font-semibold">{cat.name}</span>
            <span className="text-[10px] font-mono text-muted-foreground uppercase">
              {cat.is_income ? "Income" : "Expense"}
            </span>
          </Card>
        ))}
      </div>
    </div>
  );
}
