"use client";

import * as React from "react";
import { Check, ClipboardCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface ParentApprovalRow {
  id: string;
  minor_workspace_name: string;
  payee_merchant: string;
  amount: number;
  category_name: string;
  purpose_note: string;
  status: "pending" | "approved" | "rejected" | "expired";
  created_at: string;
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(val);
}

export default function ParentApprovalsPage() {
  const { activeWorkspace } = useAuth();
  const [approvals, setApprovals] = React.useState<ParentApprovalRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [actingId, setActingId] = React.useState<string | null>(null);

  const loadApprovals = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "parent") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await apiRequest<ParentApprovalRow[]>(
        `/api/proxy/workspaces/${activeWorkspace.id}/parent/approvals`,
        { workspaceId: activeWorkspace.id }
      );
      setApprovals(Array.isArray(list) ? list : []);
    } catch {
      setApprovals([]);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  if (activeWorkspace && activeWorkspace.workspace_type !== "parent") {
    return (
      <WorkspaceRestrictedCard
        activeWorkspace={activeWorkspace}
        requiredType="parent"
        moduleName="Parent Approval Queue"
      />
    );
  }

  const decide = async (approvalId: string, decision: "approved" | "rejected") => {
    if (!activeWorkspace) return;
    setActingId(approvalId);
    try {
      await apiRequest(`/api/proxy/workspaces/${activeWorkspace.id}/parent/approvals/${approvalId}/decision`, {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({ decision }),
      });
      toast.success(`Request ${decision}`);
      await loadApprovals();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to apply decision");
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <ClipboardCheck className="h-6 w-6 text-primary" />
          Pending Approvals Queue
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Review high-value or threshold-exceeding requests from your authorized linked minor workspaces.
        </p>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Approval Requests ({approvals.length})</h2>
        {loading ? (
          <div className="h-24 rounded-lg bg-secondary animate-pulse" />
        ) : approvals.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No minor spend approval requests awaiting review.</p>
        ) : (
          <div className="divide-y divide-border">
            {approvals.map((a) => (
              <div key={a.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{a.payee_merchant}</span>
                    <Badge variant="outline">{a.minor_workspace_name}</Badge>
                    <Badge
                      variant={
                        a.status === "approved" ? "income" : a.status === "rejected" ? "destructive" : "warning"
                      }
                    >
                      {a.status}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {a.purpose_note} • {a.created_at.slice(0, 10)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-sm mr-2">{formatInr(a.amount)}</span>
                  {a.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        disabled={actingId === a.id}
                        onClick={() => decide(a.id, "approved")}
                        className="gap-1"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actingId === a.id}
                        onClick={() => decide(a.id, "rejected")}
                        className="gap-1"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
