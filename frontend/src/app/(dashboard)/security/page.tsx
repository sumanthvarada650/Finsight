"use client";

import * as React from "react";
import { ShieldCheck, Lock, Download, RefreshCw, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { apiRequest, commonApi } from "@/lib/api";

interface SessionItem {
  id: string;
  device: string;
  is_current: boolean;
}

export default function SecurityPage() {
  const { activeWorkspace, user, refreshSession } = useAuth();
  const [logs, setLogs] = React.useState<Array<Record<string, unknown>>>([]);
  const [sessions, setSessions] = React.useState<SessionItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [exporting, setExporting] = React.useState(false);

  const [totpSecret, setTotpSecret] = React.useState<string | null>(null);
  const [otpAuthUrl, setOtpAuthUrl] = React.useState<string | null>(null);
  const [totpCode, setTotpCode] = React.useState("");
  const [totpBusy, setTotpBusy] = React.useState(false);

  const loadSecurityState = React.useCallback(async () => {
    setLoading(true);
    try {
      const [items, sessList] = await Promise.all([
        commonApi.listAuditLogs(activeWorkspace?.id),
        apiRequest<SessionItem[]>("/api/proxy/security/sessions", {
          workspaceId: activeWorkspace?.id,
        }).catch(() => []),
      ]);
      setLogs(Array.isArray(items) ? items : []);
      setSessions(Array.isArray(sessList) ? sessList : []);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  React.useEffect(() => {
    loadSecurityState();
  }, [loadSecurityState]);

  const handleSetup2fa = async () => {
    setTotpBusy(true);
    try {
      const res = await apiRequest<{ secret: string; otpauth_url: string }>("/api/proxy/security/2fa/setup", {
        method: "POST",
        workspaceId: activeWorkspace?.id,
      });
      setTotpSecret(res.secret);
      setOtpAuthUrl(res.otpauth_url);
      toast.success("Authenticator secret generated. Enter the 6-digit code to activate.");
    } catch {
      toast.error("Failed to initialize 2FA setup");
    } finally {
      setTotpBusy(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totpCode.trim().length < 6) return;
    setTotpBusy(true);
    try {
      await apiRequest("/api/proxy/security/2fa/verify", {
        method: "POST",
        workspaceId: activeWorkspace?.id,
        body: JSON.stringify({ code: totpCode.trim() }),
      });
      setTotpSecret(null);
      setOtpAuthUrl(null);
      setTotpCode("");
      await refreshSession();
      await loadSecurityState();
      toast.success("Two-Factor Authentication enabled");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid TOTP verification code");
    } finally {
      setTotpBusy(false);
    }
  };

  const handleDisable2fa = async () => {
    setTotpBusy(true);
    try {
      await apiRequest("/api/proxy/security/2fa/disable", {
        method: "POST",
        workspaceId: activeWorkspace?.id,
      });
      await refreshSession();
      await loadSecurityState();
      toast.success("Two-Factor Authentication disabled");
    } catch {
      toast.error("Failed to disable 2FA");
    } finally {
      setTotpBusy(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await fetch("/api/proxy/security/export-data?format=json", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "finsight-dpdp-export.json";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Downloaded personal data archive");
    } catch {
      toast.error("Failed to download archive");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-emerald-500" />
            Security & Audit Logs
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            TOTP two-factor enrollment, active sessions, audit events, and DPDP data portability.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExport} disabled={exporting} className="gap-1.5">
            <Download className="h-3.5 w-3.5" /> {exporting ? "Exporting..." : "Export JSON"}
          </Button>
          <Button variant="outline" size="sm" onClick={loadSecurityState} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      <Card className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">Two-Factor Authentication (TOTP)</h2>
              <Badge variant={user?.is_totp_enabled ? "income" : "outline"}>
                {user?.is_totp_enabled ? "Enabled" : "Not Enabled"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Protect your account with an RFC 6238 authenticator secret verified server-side.
            </p>
          </div>
          {user?.is_totp_enabled ? (
            <Button variant="outline" size="sm" onClick={handleDisable2fa} disabled={totpBusy}>
              Disable 2FA
            </Button>
          ) : (
            <Button size="sm" onClick={handleSetup2fa} disabled={totpBusy} className="gap-1.5">
              <KeyRound className="h-3.5 w-3.5" /> Configure TOTP
            </Button>
          )}
        </div>

        {totpSecret && (
          <form onSubmit={handleVerify2fa} className="rounded-xl border border-border bg-secondary/40 p-4 space-y-3">
            <div className="text-xs space-y-1">
              <p className="font-semibold">Authenticator Setup Key</p>
              <p className="font-mono text-primary break-all">{totpSecret}</p>
              {otpAuthUrl && <p className="text-[11px] text-muted-foreground break-all">{otpAuthUrl}</p>}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="Enter 6-digit TOTP code"
                className="h-9 w-48 rounded-lg border border-border bg-background px-3 text-xs font-mono"
              />
              <Button type="submit" size="sm" disabled={totpBusy || totpCode.trim().length < 6}>
                Verify & Activate
              </Button>
            </div>
          </form>
        )}
      </Card>

      {sessions.length > 0 && (
        <Card className="p-5 space-y-2">
          <h2 className="text-sm font-semibold">Active Sessions ({sessions.length})</h2>
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between text-xs py-1.5">
              <span>{s.device}</span>
              <Badge variant="outline">{s.is_current ? "Current Session" : s.id}</Badge>
            </div>
          ))}
        </Card>
      )}

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Recent Security Audit Trail ({logs.length})</h2>
        {loading ? (
          <div className="h-24 rounded-lg bg-secondary animate-pulse" />
        ) : logs.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No audit events recorded yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {logs.slice(0, 20).map((log) => (
              <div key={String(log.id)} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-mono font-medium">{String(log.action)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {String(log.entity_type || "session")}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground">
                  {String(log.created_at || "").slice(0, 19).replace("T", " ")}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
