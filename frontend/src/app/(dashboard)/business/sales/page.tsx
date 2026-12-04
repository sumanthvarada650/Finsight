"use client";

import * as React from "react";
import { Plus, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface SaleRow {
  id: string;
  gross_amount: number;
  tax_amount: number;
  net_amount: number;
  cogs: number;
  payment_mode: string;
  sold_at: string;
}

interface InventoryOption {
  id: string;
  sku: string;
  name: string;
  selling_price: number;
  quantity_on_hand: number;
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(val);
}

export default function BusinessSalesPage() {
  const { activeWorkspace } = useAuth();
  const [sales, setSales] = React.useState<SaleRow[]>([]);
  const [inventory, setInventory] = React.useState<InventoryOption[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [itemId, setItemId] = React.useState("");
  const [quantity, setQuantity] = React.useState("1");
  const [grossAmount, setGrossAmount] = React.useState("");
  const [taxRatePct, setTaxRatePct] = React.useState("18");
  const [paymentMode, setPaymentMode] = React.useState("upi");
  const [submitting, setSubmitting] = React.useState(false);

  const loadData = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "business") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [sList, iList] = await Promise.all([
        apiRequest<SaleRow[]>("/api/proxy/business/sales", { workspaceId: activeWorkspace.id }),
        apiRequest<InventoryOption[]>("/api/proxy/business/inventory", { workspaceId: activeWorkspace.id }),
      ]);
      setSales(Array.isArray(sList) ? sList : []);
      setInventory(Array.isArray(iList) ? iList : []);
    } catch {
      setSales([]);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  if (activeWorkspace && activeWorkspace.workspace_type !== "business") {
    return <WorkspaceRestrictedCard activeWorkspace={activeWorkspace} requiredType="business" moduleName="Business Sales" />;
  }

  const handleRecordSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    setSubmitting(true);
    try {
      await apiRequest("/api/proxy/business/sales", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({
          inventory_item_id: itemId || null,
          quantity: Number(quantity) || 1,
          gross_amount: grossAmount ? Number(grossAmount) : null,
          tax_rate_pct: Number(taxRatePct) || 0,
          payment_mode: paymentMode,
        }),
      });
      toast.success("Sale recorded and inventory/balance updated");
      setGrossAmount("");
      setItemId("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to record sale");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <ShoppingBag className="h-6 w-6 text-amber-500" />
          Business Sales Ledger
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Record UPI/POS sales with automatic GST calculation, COGS tracking, and inventory deduction.
        </p>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Record New Sale</h2>
        <form onSubmit={handleRecordSale} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          >
            <option value="">Custom Sale (No SKU)</option>
            {inventory.map((it) => (
              <option key={it.id} value={it.id}>
                {it.sku} — {it.name} ({it.quantity_on_hand} left @ {formatInr(it.selling_price)})
              </option>
            ))}
          </select>
          <input
            type="number"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="Qty"
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={grossAmount}
            onChange={(e) => setGrossAmount(e.target.value)}
            placeholder={itemId ? "Override amount (optional)" : "Gross amount (INR)"}
            required={!itemId}
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <select
            value={paymentMode}
            onChange={(e) => setPaymentMode(e.target.value)}
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          >
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="bank_transfer">Bank Transfer</option>
          </select>
          <div className="flex gap-2">
            <input
              type="number"
              min="0"
              max="28"
              step="0.5"
              value={taxRatePct}
              onChange={(e) => setTaxRatePct(e.target.value)}
              placeholder="GST %"
              className="w-20 h-9 rounded-lg border border-border bg-background px-2 text-xs"
            />
            <Button type="submit" size="sm" disabled={submitting} className="flex-1 gap-1 h-9">
              <Plus className="h-3.5 w-3.5" /> Record
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Recent Sales ({sales.length})</h2>
        {loading ? (
          <div className="h-24 rounded-lg bg-secondary animate-pulse" />
        ) : sales.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No sales recorded yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {sales.map((s) => (
              <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-mono font-semibold">{formatInr(s.net_amount)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    Taxable: {formatInr(s.gross_amount)} • GST: {formatInr(s.tax_amount)} • COGS: {formatInr(s.cogs)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="uppercase text-[10px]">
                    {s.payment_mode}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">{s.sold_at.slice(0, 10)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
