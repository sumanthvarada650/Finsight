"use client";

import * as React from "react";
import { CheckCircle2, FileSpreadsheet, Plus, RotateCcw, Upload } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";

interface IngestHistoryItem {
  id: string;
  file_name: string;
  file_type: string;
  bank_detected: string;
  row_count: number;
  status: string;
  created_at: string;
}

interface DryRunPreview {
  dry_run?: boolean;
  detected_bank?: string;
  total_rows?: number;
  new_rows_count?: number;
  duplicate_rows_count?: number;
}

export default function ImportPage() {
  const { activeWorkspace } = useAuth();
  const [history, setHistory] = React.useState<IngestHistoryItem[]>([]);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<DryRunPreview | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [rollingBackId, setRollingBackId] = React.useState<string | null>(null);

  const [manualPayee, setManualPayee] = React.useState("");
  const [manualAmount, setManualAmount] = React.useState("");
  const [manualType, setManualType] = React.useState<"debit" | "credit">("debit");
  const [manualSaving, setManualSaving] = React.useState(false);

  const loadHistory = React.useCallback(async () => {
    if (!activeWorkspace) return;
    try {
      const list = await apiRequest<IngestHistoryItem[]>("/api/proxy/ingest/history", {
        workspaceId: activeWorkspace.id,
      });
      setHistory(Array.isArray(list) ? list : []);
    } catch {
      setHistory([]);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const submitFile = async (dryRun: boolean) => {
    if (!selectedFile || !activeWorkspace) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("dry_run", dryRun ? "true" : "false");
      const res = await apiRequest<Record<string, unknown>>("/api/proxy/ingest/upload", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: formData,
      });
      if (dryRun) {
        setPreview(res as DryRunPreview);
        toast.success(`Preview ready: ${String(res.new_rows_count || 0)} new rows`);
      } else {
        setPreview(null);
        setSelectedFile(null);
        toast.success(String(res.message || "Statement imported"));
        await loadHistory();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to process statement");
    } finally {
      setUploading(false);
    }
  };

  const handleRollback = async (ingestId: string) => {
    if (!activeWorkspace) return;
    setRollingBackId(ingestId);
    try {
      await apiRequest(`/api/proxy/ingest/undo/${ingestId}`, {
        method: "POST",
        workspaceId: activeWorkspace.id,
      });
      toast.success("Import batch rolled back");
      await loadHistory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rollback failed");
    } finally {
      setRollingBackId(null);
    }
  };

  const submitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !manualPayee.trim() || !manualAmount) return;
    setManualSaving(true);
    try {
      await apiRequest("/api/proxy/ingest/manual", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({
          date: new Date().toISOString().slice(0, 10),
          payee_merchant: manualPayee.trim(),
          amount: Number(manualAmount),
          txn_type: manualType,
        }),
      });
      toast.success("Manual transaction posted");
      setManualPayee("");
      setManualAmount("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to post entry");
    } finally {
      setManualSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <FileSpreadsheet className="h-6 w-6 text-primary" />
          Statement Import Center
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Upload CSV/XLSX bank statements with dry-run deduplication, batch rollback, or manual entry.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold">Upload CSV / Excel Statement</h2>
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => {
              setSelectedFile(e.target.files?.[0] || null);
              setPreview(null);
            }}
            className="block w-full text-xs text-muted-foreground file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-border file:text-xs file:font-medium file:bg-secondary"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!selectedFile || uploading}
              onClick={() => submitFile(true)}
            >
              Dry-Run Preview
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selectedFile || uploading}
              onClick={() => submitFile(false)}
              className="gap-1.5"
            >
              <Upload className="h-3.5 w-3.5" /> {uploading ? "Processing..." : "Import Statement"}
            </Button>
          </div>
          {preview && (
            <div className="rounded-xl border border-border bg-secondary/40 p-3 text-xs space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                Detected Format: {preview.detected_bank}
              </p>
              <p className="text-muted-foreground">
                Total parsed: {preview.total_rows} • New rows: {preview.new_rows_count} • Duplicates skipped:{" "}
                {preview.duplicate_rows_count}
              </p>
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold">Quick Manual Entry</h2>
          <form onSubmit={submitManual} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={manualPayee}
                onChange={(e) => setManualPayee(e.target.value)}
                placeholder="Enter payee or merchant"
                className="sm:col-span-2 h-9 rounded-lg border border-border bg-background px-3 text-xs"
                required
              />
              <input
                type="number"
                min="1"
                step="0.01"
                value={manualAmount}
                onChange={(e) => setManualAmount(e.target.value)}
                placeholder="Amount (INR)"
                className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
                required
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <select
                value={manualType}
                onChange={(e) => setManualType(e.target.value as "debit" | "credit")}
                className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
              >
                <option value="debit">Debit (Expense)</option>
                <option value="credit">Credit (Income)</option>
              </select>
              <Button type="submit" size="sm" disabled={manualSaving} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" /> {manualSaving ? "Posting..." : "Post Entry"}
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Recent Import Batches ({history.length})</h2>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No statement batches uploaded in this workspace yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {history.map((item) => (
              <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-medium">{item.file_name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    Bank: {item.bank_detected} • Rows: {item.row_count} • {item.created_at.slice(0, 10)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={item.status === "rolled_back" ? "outline" : "income"}>{item.status}</Badge>
                  {item.status !== "rolled_back" && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={rollingBackId === item.id}
                      onClick={() => handleRollback(item.id)}
                      className="gap-1"
                    >
                      <RotateCcw className="h-3 w-3" /> Rollback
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
