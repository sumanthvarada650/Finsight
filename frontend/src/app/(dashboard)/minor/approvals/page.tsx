"use client";

import * as React from "react";
import { ClipboardCheck, Plus } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface MinorApprovalRow {
  id: string;
  payee_merchant: string;
  amount: number;
  category_name: string;
  purpose_note: string;
  status: "pending" | "approved" | "rejected" | "expired";
  parent_note?: string | null;
  created_at: string;
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(val);
}

export default function MinorApprovalsPage() {
  const { activeWorkspace } = useAuth();
  const [approvals, setApprovals] = React.useState<MinorApprovalRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [payee, setPayee] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [purpose, setPurpose] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const loadApprovals = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "minor") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await apiRequest<MinorApprovalRow[]>(
        `/api/proxy/workspaces/${activeWorkspace.id}/minor/approvals`,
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

  if (activeWorkspace && activeWorkspace.workspace_type !== "minor") {
    return (
      <WorkspaceRestrictedCard
        activeWorkspace={activeWorkspace}
        requiredType="minor"
        moduleName="Minor Approval Requests"
      />
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/proxy/workspaces/${activeWorkspace.id}/minor/approvals`, {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({
          payee_merchant: payee.trim(),
          amount: Number(amount),
          category_name: "Shopping",
          purpose_note: purpose.trim(),
        }),
      });
      toast.success("Approval request sent to your linked parent");
      setPayee("");
      setAmount("");
      setPurpose("");
      await loadApprovals();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit approval request");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <ClipboardCheck className="h-6 w-6 text-primary" />
          Approval Requests
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Submit spend requests above your configured approval threshold to your linked parent workspace.
        </p>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Request Parent Approval</h2>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={payee}
            onChange={(e) => setPayee(e.target.value)}
            placeholder="Enter merchant name"
            required
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <input
            type="number"
            min="1"
            step="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount (INR)"
            required
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <input
            type="text"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="Enter purpose note"
            required
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <Button type="submit" size="sm" disabled={submitting} className="h-9 gap-1.5">
            <Plus className="h-3.5 w-3.5" /> {submitting ? "Sending..." : "Submit Request"}
          </Button>
        </form>
      </Card>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Request History ({approvals.length})</h2>
        {loading ? (
          <div className="h-24 rounded-lg bg-secondary animate-pulse" />
        ) : approvals.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No approval requests submitted yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {approvals.map((a) => (
              <div key={a.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{a.payee_merchant}</span>
                    <Badge
                      variant={
                        a.status === "approved" ? "income" : a.status === "rejected" ? "destructive" : "warning"
                      }
                    >
                      {a.status}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {a.purpose_note} {a.parent_note ? `• Parent note: ${a.parent_note}` : ""}
                  </p>
                </div>
                <span className="font-mono font-bold text-sm">{formatInr(a.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
