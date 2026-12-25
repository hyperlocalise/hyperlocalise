"use client";

/** Mock-up only: one look for "you can't change this". */
import { LockKeyIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { cn } from "@/lib/primitives/cn";
import { Text } from "./typography";
import { StatusBadge } from "./status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

export type LockedKind = "locked" | "view-only";

const dark = () => typeof window !== "undefined" && window.location.search.includes("lock=dark");

export function LockedIcon({ kind, className }: { kind: LockedKind; className?: string }) {
  return (
    <LockKeyIcon
      aria-hidden
      weight="fill"
      className={cn(
        "size-4 shrink-0",
        kind === "locked" && !dark() ? "text-warning" : "text-foreground",
        className,
      )}
    />
  );
}

export function LockedMark({ kind, reason }: { kind: LockedKind; reason: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className="flex size-5 shrink-0 items-center justify-center" />}
      >
        <LockedIcon kind={kind} />
      </TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}

export function LockedNote({
  kind,
  title,
  children,
  action,
}: {
  kind: LockedKind;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-9 w-full items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5">
      <LockedIcon kind={kind} />
      <Text tagName="span" size="small">
        <Text tagName="span" weight="semibold" size="inherit">
          {title}
        </Text>{" "}
        {children}
      </Text>
      {action ? <span className="ms-auto">{action}</span> : null}
    </div>
  );
}

/** A switch people may not change: its value in words. */
export function OnOff({ on }: { on: boolean }) {
  return <StatusBadge status={on ? "done" : "stopped"}>{on ? "On" : "Off"}</StatusBadge>;
}

export function PlainValue({ children }: { children: ReactNode }) {
  return (
    <Text tagName="span" size="small" weight="medium">
      {children}
    </Text>
  );
}
