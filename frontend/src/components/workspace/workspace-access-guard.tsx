"use client";

import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { WorkspaceSummary, WorkspaceType } from "@/lib/api";
import { WORKSPACE_META } from "@/lib/navigation";

export function WorkspaceRestrictedCard({
  activeWorkspace,
  requiredType,
  moduleName,
}: {
  activeWorkspace: WorkspaceSummary | null;
  requiredType: WorkspaceType;
  moduleName: string;
}) {
  const requiredLabel = WORKSPACE_META[requiredType].shortLabel;
  return (
    <Card className="p-8 max-w-xl mx-auto text-center space-y-3 border-destructive/40">
      <div className="mx-auto h-11 w-11 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center">
        <ShieldAlert className="h-5 w-5" />
      </div>
      <Badge variant="destructive">403 — {requiredLabel} Workspace Required</Badge>
      <h1 className="text-lg font-bold">
        {moduleName} is restricted to {WORKSPACE_META[requiredType].label}
      </h1>
      <p className="text-xs text-muted-foreground">
        Your active workspace (<strong>{activeWorkspace?.name ?? "Unknown"}</strong>) does not have permission for this module.
      </p>
      <Link href="/select-workspace">
        <Button size="sm">Switch Workspace</Button>
      </Link>
    </Card>
  );
}
