"use client";

import * as React from "react";
import Link from "next/link";
import { Calculator, GraduationCap, Target } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { workspaceApi } from "@/lib/api";
import { WorkspaceRestrictedCard } from "@/components/workspace/workspace-access-guard";

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(val);
}

const MODULES = [
  {
    title: "1. The 50 / 30 / 20 Rule",
    summary: "Split your monthly allowance intentionally: 50% essentials, 30% wants, and 20% straight to savings goals.",
  },
  {
    title: "2. Guardrail Awareness (₹3,000 Rule)",
    summary: "Requests exceeding your approval threshold pause for parent sign-off so impulse purchases cool down.",
  },
  {
    title: "3. Compounding Habit",
    summary: "Moving even ₹500/month into a Savings Goal compounds to ₹6,000+ plus interest discipline in a year.",
  },
];

export default function MinorLearningPage() {
  const { activeWorkspace } = useAuth();
  const [allowance, setAllowance] = React.useState(3000);

  React.useEffect(() => {
    if (!activeWorkspace || activeWorkspace.workspace_type !== "minor") return;
    workspaceApi
      .getMinorPermissions(activeWorkspace.id)
      .then((perms) => {
        const first = perms?.[0] as { allowance_amount_minor?: number } | undefined;
        if (first?.allowance_amount_minor && first.allowance_amount_minor > 0) {
          setAllowance(Math.round(first.allowance_amount_minor / 100));
        }
      })
      .catch(() => undefined);
  }, [activeWorkspace]);

  if (activeWorkspace && activeWorkspace.workspace_type !== "minor") {
    return (
      <WorkspaceRestrictedCard
        activeWorkspace={activeWorkspace}
        requiredType="minor"
        moduleName="Financial Learning"
      />
    );
  }

  const needs = Math.round(allowance * 0.5);
  const wants = Math.round(allowance * 0.3);
  const savings = allowance - needs - wants;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <GraduationCap className="h-6 w-6 text-primary" />
            Financial Learning Studio
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Interactive 50/30/20 allowance planner and saving fundamentals for minor workspaces.
          </p>
        </div>
        <Link href="/goals">
          <Button size="sm" className="gap-1.5">
            <Target className="h-3.5 w-3.5" /> Open Savings Goals
          </Button>
        </Link>
      </div>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-1.5">
            <Calculator className="h-4 w-4 text-primary" /> 50 / 30 / 20 Allowance Planner
          </h2>
          <span className="font-mono font-bold text-sm">{formatInr(allowance)} / month</span>
        </div>
        <input
          type="range"
          min={500}
          max={15000}
          step={250}
          value={allowance}
          onChange={(e) => setAllowance(Number(e.target.value))}
          className="w-full accent-primary"
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-border bg-secondary/40 p-3">
            <p className="text-muted-foreground">Needs (50%)</p>
            <p className="text-lg font-bold font-mono mt-0.5">{formatInr(needs)}</p>
          </div>
          <div className="rounded-xl border border-border bg-secondary/40 p-3">
            <p className="text-muted-foreground">Wants (30%)</p>
            <p className="text-lg font-bold font-mono mt-0.5">{formatInr(wants)}</p>
          </div>
          <div className="rounded-xl border border-border bg-emerald-500/10 border-emerald-500/30 p-3">
            <p className="text-emerald-500 font-medium">Savings Goal (20%)</p>
            <p className="text-lg font-bold font-mono mt-0.5">{formatInr(savings)}</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {MODULES.map((m) => (
          <Card key={m.title} className="p-5 space-y-2">
            <h3 className="text-sm font-semibold">{m.title}</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">{m.summary}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
