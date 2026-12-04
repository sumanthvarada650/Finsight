"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Info, RefreshCw, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";

interface InsightItem {
  id: string;
  category: string;
  severity: string;
  title: string;
  description: string;
  why: string;
  action_label: string;
}

export default function InsightsPage() {
  const { activeWorkspace } = useAuth();
  const [feed, setFeed] = React.useState<InsightItem[]>([]);
  const [loading, setLoading] = React.useState(true);

  const loadFeed = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const items = await apiRequest<InsightItem[]>("/api/proxy/insights/feed", {
        workspaceId: activeWorkspace.id,
      });
      setFeed(Array.isArray(items) ? items : []);
    } catch {
      setFeed([]);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" />
            Explainable Financial Insights
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Transparent, rationale-backed signals for <strong>{activeWorkspace?.name}</strong>.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadFeed()} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {feed.map((item) => {
            const targetHref = item.action_label.toLowerCase().includes("subscription")
              ? "/subscriptions"
              : "/budgets";
            return (
              <Card key={item.id} className="p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                    {item.category}
                  </span>
                  <h2 className="text-base font-bold">{item.title}</h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.description}</p>
                  <div className="rounded-lg border border-border bg-secondary/40 p-2.5 text-[11px] text-muted-foreground flex items-start gap-2">
                    <Info className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                    <span>{item.why}</span>
                  </div>
                </div>
                <Link href={targetHref}>
                  <Button variant="outline" size="sm" className="gap-1.5 w-full justify-between">
                    {item.action_label}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
