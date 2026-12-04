"use client";

import * as React from "react";
import { Package, Plus } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface InventoryRow {
  id: string;
  sku: string;
  name: string;
  unit: string;
  unit_cost: number;
  selling_price: number;
  quantity_on_hand: number;
  reorder_level: number;
  is_low_stock: boolean;
  valuation: number;
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(val);
}

export default function BusinessInventoryPage() {
  const { activeWorkspace } = useAuth();
  const [items, setItems] = React.useState<InventoryRow[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [sku, setSku] = React.useState("");
  const [name, setName] = React.useState("");
  const [unitCost, setUnitCost] = React.useState("");
  const [sellingPrice, setSellingPrice] = React.useState("");
  const [qty, setQty] = React.useState("10");
  const [submitting, setSubmitting] = React.useState(false);

  const loadInventory = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "business") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await apiRequest<InventoryRow[]>("/api/proxy/business/inventory", {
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
    loadInventory();
  }, [loadInventory]);

  if (activeWorkspace && activeWorkspace.workspace_type !== "business") {
    return (
      <WorkspaceRestrictedCard
        activeWorkspace={activeWorkspace}
        requiredType="business"
        moduleName="Business Inventory"
      />
    );
  }

  const handleCreateSku = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    setSubmitting(true);
    try {
      await apiRequest("/api/proxy/business/inventory", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({
          sku: sku.trim(),
          name: name.trim(),
          unit_cost: Number(unitCost),
          selling_price: Number(sellingPrice),
          quantity_on_hand: Number(qty) || 0,
          reorder_level: 5,
        }),
      });
      toast.success("Inventory item added");
      setSku("");
      setName("");
      setUnitCost("");
      setSellingPrice("");
      await loadInventory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add SKU");
    } finally {
      setSubmitting(false);
    }
  };

  const adjustStock = async (itemId: string, movementType: "stock_in" | "sale_out", delta: number) => {
    if (!activeWorkspace) return;
    try {
      await apiRequest(`/api/proxy/business/inventory/${itemId}/adjust`, {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({ movement_type: movementType, quantity_delta: delta }),
      });
      await loadInventory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Stock update failed");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Package className="h-6 w-6 text-amber-500" />
          Inventory &amp; Stock Control
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Manage SKUs, cost vs selling prices, live reorder alerts, and audit-logged stock movements.
        </p>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Add SKU</h2>
        <form onSubmit={handleCreateSku} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <input
            type="text"
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="Enter SKU code"
            required
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter product name"
            required
            className="lg:col-span-2 h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
            placeholder="Cost (INR)"
            required
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={sellingPrice}
            onChange={(e) => setSellingPrice(e.target.value)}
            placeholder="Price (INR)"
            required
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min="0"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="Qty"
              className="w-20 h-9 rounded-lg border border-border bg-background px-2 text-xs"
            />
            <Button type="submit" size="sm" disabled={submitting} className="flex-1 h-9 gap-1">
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Stock Catalog ({items.length})</h2>
        {loading ? (
          <div className="h-24 rounded-lg bg-secondary animate-pulse" />
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No SKUs added yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {items.map((item) => (
              <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-muted-foreground">{item.sku}</span>
                    <span className="font-semibold">{item.name}</span>
                    {item.is_low_stock && <Badge variant="warning">Low Stock</Badge>}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Cost: {formatInr(item.unit_cost)} • Sell: {formatInr(item.selling_price)} • Valuation:{" "}
                    {formatInr(item.valuation)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold">
                    {item.quantity_on_hand} {item.unit}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => adjustStock(item.id, "stock_in", 5)}>
                    +5
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => adjustStock(item.id, "sale_out", 1)}>
                    -1
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
