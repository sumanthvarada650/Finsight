"use client";

import * as React from "react";
import { Plus, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

interface PartyRow {
  id: string;
  name: string;
  party_type: "customer" | "supplier";
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  net_balance: number;
}

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(val);
}

export default function BusinessCustomersPage() {
  const { activeWorkspace } = useAuth();
  const [parties, setParties] = React.useState<PartyRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [name, setName] = React.useState("");
  const [partyType, setPartyType] = React.useState<"customer" | "supplier">("customer");
  const [gstin, setGstin] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const loadParties = React.useCallback(async () => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "business") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await apiRequest<PartyRow[]>("/api/proxy/business/parties", {
        workspaceId: activeWorkspace.id,
      });
      setParties(Array.isArray(list) ? list : []);
    } catch {
      setParties([]);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadParties();
  }, [loadParties]);

  if (activeWorkspace && activeWorkspace.workspace_type !== "business") {
    return (
      <WorkspaceRestrictedCard
        activeWorkspace={activeWorkspace}
        requiredType="business"
        moduleName="Customers & Suppliers"
      />
    );
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    setSubmitting(true);
    try {
      await apiRequest("/api/proxy/business/parties", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({
          name: name.trim(),
          party_type: partyType,
          gstin: gstin.trim() || null,
          phone: phone.trim() || null,
        }),
      });
      toast.success("Party saved");
      setName("");
      setGstin("");
      setPhone("");
      await loadParties();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save party");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <UserCheck className="h-6 w-6 text-amber-500" />
          Customers &amp; Suppliers
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Manage GSTIN profiles, credit/Udhar balances, and billing contacts.
        </p>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Add Customer or Supplier</h2>
        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter party name"
            required
            className="sm:col-span-2 h-9 rounded-lg border border-border bg-background px-3 text-xs"
          />
          <select
            value={partyType}
            onChange={(e) => setPartyType(e.target.value as "customer" | "supplier")}
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
          >
            <option value="customer">Customer</option>
            <option value="supplier">Supplier</option>
          </select>
          <input
            type="text"
            value={gstin}
            onChange={(e) => setGstin(e.target.value)}
            placeholder="GSTIN (optional)"
            className="h-9 rounded-lg border border-border bg-background px-3 text-xs font-mono"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone"
              className="w-28 h-9 rounded-lg border border-border bg-background px-2 text-xs"
            />
            <Button type="submit" size="sm" disabled={submitting} className="flex-1 h-9 gap-1">
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Directory ({parties.length})</h2>
        {loading ? (
          <div className="h-24 rounded-lg bg-secondary animate-pulse" />
        ) : parties.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No parties added yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {parties.map((p) => (
              <div key={p.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{p.name}</span>
                    <Badge variant="outline">{p.party_type}</Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    {p.gstin ? `GSTIN: ${p.gstin}` : "Unregistered"} {p.phone ? `• ${p.phone}` : ""}
                  </p>
                </div>
                <span className="font-mono font-semibold">{formatInr(p.net_balance)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
