"use client";

import * as React from "react";
import { Calendar, RefreshCw, Repeat } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { formatINR } from "@/lib/utils";
import type { RecurringItem } from "@/components/dashboard/recurring-payments-widget";

export default function SubscriptionsPage() {
  const { activeWorkspace } = useAuth();
  const [items, setItems] = React.useState<RecurringItem[]>([]);
  const [loading, setLoading] = React.useState(true);

  const loadRecurring = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const list = await apiRequest<RecurringItem[]>("/api/proxy/insights/recurring", {
        workspaceId: activeWorkspace.id,
      });
      setItems(Array.isArray(list) ? list : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    void loadRecurring();
  }, [loadRecurring]);

  const totalMonthly = items.reduce((sum, i) => sum + Math.abs(i.amount || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Repeat className="h-6 w-6 text-primary" />
            Subscriptions &amp; Recurring Mandates
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Detected recurring commitments, rent, EMIs, and OTT subscriptions for <strong>{activeWorkspace?.name}</strong>.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadRecurring()} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Detected Recurring Items</p>
          <p className="text-2xl font-bold font-mono">{items.length}</p>
        </Card>
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Total Cycle Commitment</p>
          <p className="text-2xl font-bold font-mono text-primary">{formatINR(totalMonthly)}</p>
        </Card>
        <Card className="p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Next Scheduled Due</p>
          <p className="text-sm font-semibold mt-1">
            {items[0] ? `${items[0].payee_merchant} (${items[0].next_due_date})` : "None detected"}
          </p>
        </Card>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => (
            <Card key={item.payee_merchant} className="p-5 flex items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="font-semibold text-sm truncate">{item.payee_merchant}</p>
                <p className="text-xs text-muted-foreground capitalize">
                  {item.recurring_type} &bull; {item.frequency} &bull; Confidence {item.confidence_label || "High"}
                </p>
                <p className="text-[11px] font-mono text-muted-foreground inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-primary" />
                  Next due: {item.next_due_date} (in {Math.max(0, item.days_until_due)}d)
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-lg font-bold font-mono tabular-nums">{formatINR(Math.abs(item.amount))}</p>
                <p className="text-[10px] font-mono text-muted-foreground">Last: {item.last_seen_date}</p>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
