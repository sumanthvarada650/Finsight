"use client";

import * as React from "react";
import { Bot, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest } from "@/lib/api";

interface AssistantResponse {
  answer: string;
  grounding_mode: string;
  cited_metrics: {
    workspace_name: string;
    workspace_type: string;
    settled_balance_inr: number;
    inflow_30d_inr: number;
    outflow_30d_inr: number;
    net_30d_inr: number;
    daily_burn_inr: number;
    projected_30d_balance_inr: number;
    anomaly_count: number;
    recurring_count: number;
  };
  suggestions: string[];
}

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  groundingMode?: string;
}

const QUICK_PROMPTS = [
  "Summarize my 30-day cash flow and balance",
  "Which categories led my last 30 days of spending?",
  "What is my 30-day projected balance?",
  "Do I have any unusual spending alerts?",
];

function formatInr(val: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(val);
}

export default function AssistantPage() {
  const { activeWorkspace } = useAuth();
  const [question, setQuestion] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [turns, setTurns] = React.useState<ChatTurn[]>([]);
  const [latestMetrics, setLatestMetrics] = React.useState<AssistantResponse["cited_metrics"] | null>(null);

  const askQuestion = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || !activeWorkspace) return;
    setSending(true);
    setTurns((prev) => [...prev, { id: `u_${Date.now()}`, role: "user", text: trimmed }]);
    setQuestion("");
    try {
      const res = await apiRequest<AssistantResponse>("/api/proxy/insights/assistant", {
        method: "POST",
        workspaceId: activeWorkspace.id,
        body: JSON.stringify({ question: trimmed }),
      });
      setLatestMetrics(res.cited_metrics);
      setTurns((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          text: res.answer,
          groundingMode: res.grounding_mode,
        },
      ]);
    } catch {
      toast.error("Unable to reach assistant endpoint");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Bot className="h-6 w-6 text-primary" />
            AI Financial Assistant
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Workspace-isolated Q&A grounded strictly in verified Python and SQL ledger metrics.
          </p>
        </div>
        <Badge variant="outline" className="gap-1 w-fit">
          <ShieldCheck className="h-3 w-3 text-emerald-500" /> Zero Unverified Math
        </Badge>
      </div>

      {latestMetrics && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-4">
            <p className="text-[11px] text-muted-foreground">Settled Balance</p>
            <p className="text-lg font-bold font-mono mt-0.5">{formatInr(latestMetrics.settled_balance_inr)}</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] text-muted-foreground">30d Outflow</p>
            <p className="text-lg font-bold font-mono mt-0.5">{formatInr(latestMetrics.outflow_30d_inr)}</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] text-muted-foreground">30d Projection</p>
            <p className="text-lg font-bold font-mono mt-0.5">{formatInr(latestMetrics.projected_30d_balance_inr)}</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] text-muted-foreground">Alerts / Recurring</p>
            <p className="text-lg font-bold font-mono mt-0.5">
              {latestMetrics.anomaly_count} / {latestMetrics.recurring_count}
            </p>
          </Card>
        </div>
      )}

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => askQuestion(qp)}
              disabled={sending}
              className="rounded-lg border border-border bg-secondary/40 hover:bg-secondary px-3 py-1.5 text-xs text-left transition-colors"
            >
              {qp}
            </button>
          ))}
        </div>

        <div className="min-h-[220px] max-h-[380px] overflow-y-auto space-y-3 rounded-xl border border-border bg-background/60 p-4">
          {turns.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-12">
              Ask a question below or pick a quick prompt to query your workspace metrics.
            </p>
          ) : (
            turns.map((turn) => (
              <div
                key={turn.id}
                className={`rounded-xl p-3 text-xs leading-relaxed ${
                  turn.role === "user"
                    ? "bg-primary/10 border border-primary/20 ml-8"
                    : "bg-secondary/60 border border-border mr-8"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-[11px]">
                    {turn.role === "user" ? "You" : "FinSight Assistant"}
                  </span>
                  {turn.groundingMode && (
                    <span className="font-mono text-[10px] text-muted-foreground">{turn.groundingMode}</span>
                  )}
                </div>
                <p>{turn.text}</p>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(question);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about balances, categories, forecasts, or alerts"
            className="flex-1 h-10 rounded-xl border border-border bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <Button type="submit" size="sm" disabled={sending || question.trim().length < 2} className="gap-1.5 h-10 px-4">
            <Send className="h-3.5 w-3.5" /> {sending ? "Analyzing..." : "Ask"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
