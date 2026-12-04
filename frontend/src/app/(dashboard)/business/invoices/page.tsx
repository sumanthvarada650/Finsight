"use client";

import * as React from "react";
import { CheckCircle2, Download, FileText, Plus } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface InvoiceRow {
  id: string;
  invoice_number: string;
  invoice_type: "receivable" | "payable";
  party_name: string;
  gstin?: string | null;
  taxable_value: number;
  tax_amount: number;
  total_amount: number;
  gst_rate_pct: number;
  due_date: string;
  status: string;
}

interface AgingReport {
  receivables_aging: Array<{ bucket: string; amount: number }>;
  payables_aging: Array<{ bucket: string; amount: number }>;
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(val);
}

export default function BusinessInvoicesPage() {
  const { activeWorkspace } = useAuth();
  const [invoices, setInvoices] = React.useState<InvoiceRow[]>([]);
  const [aging, setAging] = React.useState<AgingReport | null>(null);
  const [loading, setLoading] = React.useState(true);

  const [partyName, setPartyName] = React.useState("");
  const [gstin, setGstin] = React.useState("");
  const [invoiceNumber, setInvoiceNumber] = React.useState("");
  const [invoiceType, setInvoiceType] = React.useState<"receivable" | "payable">("receivable");
  const [amount, setAmount] = React.useState("");
  const [dueDate, setDueDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = React.useState(false);

  const loadData = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "business") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [invList, agReport] = await Promise.all([
        apiRequest<InvoiceRow[]>("/api/proxy/business/invoices", { workspaceId: activeWorkspace.id }),
        apiRequest<AgingReport>("/api/proxy/business/aging-report", { workspaceId: activeWorkspace.id }),
      ]);
      setInvoices(Array.isArray(invList) ? invList : []);
      setAging(agReport);
    } catch {
      setInvoices([]);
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
        moduleName="Business Invoices & GST"
      />
    );
  }

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    setSubmitting(true);
    try {
      await apiRequest("/api/proxy/business/invoices", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({
          party_name: partyName.trim(),
          party_type: invoiceType === "receivable" ? "customer" : "supplier",
          gstin: gstin.trim() || null,
          invoice_number: invoiceNumber.trim(),
          invoice_type: invoiceType,
          amount: Number(amount),
          tax_rate_pct: 18.0,
          due_date: dueDate,
        }),
      });
      toast.success("GST invoice created");
      setPartyName("");
      setGstin("");
      setInvoiceNumber("");
      setAmount("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create invoice");
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPaid = async (id: string) => {
    if (!activeWorkspace) return;
    try {
      await apiRequest(`/api/proxy/business/invoices/${id}/mark-paid`, {
        method: "POST",
        workspaceId: activeWorkspace.id,
      });
      toast.success("Invoice marked paid and balance settled");
      await loadData();
    } catch {
      toast.error("Failed to settle invoice");
    }
  };

  const handleExportCsv = async () => {
    if (!activeWorkspace) return;
    try {
      const res = await fetch("/api/proxy/business/export-gst-csv?period=Current", {
        credentials: "same-origin",
        headers: { "X-Workspace-Id": activeWorkspace.id },
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "finsight-gst-invoices.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Exported GST CSV");
    } catch {
      toast.error("Failed to export GST CSV");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <FileText className="h-6 w-6 text-amber-500" />
            GST Invoices &amp; Aging
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Create 18% GST invoices, track Udhar receivables/payables, settle balances, and export GSTR CSV.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExportCsv} className="gap-1.5">
          <Download className="h-3.5 w-3.5" /> Export GST CSV
        </Button>
      </div>

      {aging && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {aging.receivables_aging.map((b) => (
            <Card key={b.bucket} className="p-4">
              <p className="text-[11px] text-muted-foreground">Receivable ({b.bucket})</p>
              <p className="text-lg font-bold font-mono mt-0.5">{formatInr(b.amount)}</p>
            </Card>
          ))}
        </div>
      )}

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Create Invoice / Udhar</h2>
        <form onSubmit={handleCreateInvoice} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <input
            type="text"
            value={invoiceNumber}
            onChange={(e) => setInvoiceNumber(e.target.value)}
            placeholder="Invoice # (e.g. INV-101)"
            required
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <input
            type="text"
            value={partyName}
            onChange={(e) => setPartyName(e.target.value)}
            placeholder="Enter customer or vendor"
            required
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <input
            type="text"
            value={gstin}
            onChange={(e) => setGstin(e.target.value)}
            placeholder="GSTIN (optional)"
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs font-mono"
          />
          <select
            value={invoiceType}
            onChange={(e) => setInvoiceType(e.target.value as "receivable" | "payable")}
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          >
            <option value="receivable">Receivable</option>
            <option value="payable">Payable</option>
          </select>
          <input
            type="number"
            min="1"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Taxable INR"
            required
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <div className="flex gap-2">
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-32 h-9 rounded-lg border border-border bg-background px-2 text-xs"
            />
            <Button type="submit" size="sm" disabled={submitting} className="flex-1 h-9 gap-1">
              <Plus className="h-3.5 w-3.5" /> Save
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Invoices ({invoices.length})</h2>
        {loading ? (
          <div className="h-24 rounded-lg bg-secondary animate-pulse" />
        ) : invoices.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No invoices issued yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {invoices.map((inv) => (
              <div key={inv.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold">{inv.invoice_number}</span>
                    <span>{inv.party_name}</span>
                    <Badge variant="outline">{inv.invoice_type}</Badge>
                    <Badge variant={inv.status === "paid" ? "income" : "warning"}>{inv.status}</Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Taxable: {formatInr(inv.taxable_value)} • GST ({inv.gst_rate_pct}%): {formatInr(inv.tax_amount)} •
                    Due: {inv.due_date}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-sm">{formatInr(inv.total_amount)}</span>
                  {inv.status !== "paid" && (
                    <Button variant="outline" size="sm" onClick={() => handleMarkPaid(inv.id)} className="gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                    </Button>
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
