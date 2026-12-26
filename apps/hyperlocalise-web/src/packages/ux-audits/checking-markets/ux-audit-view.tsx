"use client";
/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { UxAuditProgress, type UxAuditProgressProps } from "./following-checks/ux-audit-progress";
import { ProblemPage, type ProblemActions } from "./reading-results/problem-page";
import { UxAuditReport, type UxAuditReportTab } from "./reading-results/ux-audit-report";
import type { ReportExtras } from "./reading-results/report-overview";
import { UxAuditStart, type UxAuditStartProps } from "./starting-checks/ux-audit-start";
import type { UxAudit } from "./ux-audit";
import { uxAuditMessages as messages } from "./ux-audit.messages";

export type UxAuditViewProps = Omit<
  UxAuditStartProps,
  "onStart" | "initialSiteVerified" | "initialIncludesCheckout" | "initialRepeatsWeekly"
> &
  Pick<UxAuditProgressProps, "onShowHowToAllow" | "onRetryMarket"> &
  ProblemActions &
  ReportExtras & {
    /** The latest audit, or null when there is none yet. */
    audit: UxAudit | null;
    /** Left out for people who may not run an audit. Done once the new audit is in `audit`. */
    onStart?: UxAuditStartProps["onStart"];
    onCancel?: (auditId: string) => Promise<unknown>;
    /** Repeats the audit every week, or stops that. Left out for people who may not run an audit. */
    onRepeatChange?: (repeats: boolean) => Promise<unknown>;
  };

/** What is open within one audit, so that a new audit starts on its own first screen. */
type Place = {
  auditId: string;
  screen: "start" | "report";
  /** The start opens with the checkout switched on. */
  addsCheckout: boolean;
  tab: UxAuditReportTab;
  findingId: string | null;
};

/** A workspace's UX audit: the start, the markets while they are checked, or the report. */
export function UxAuditView({
  audit,
  onStart,
  onCancel,
  onShowHowToAllow,
  onRetryMarket,
  onCreateIssue,
  onDismiss,
  onCheckAgain,
  onRestore,
  onRepeatChange,
  onAddNumbers,
  technicalChecks,
  ...start
}: UxAuditViewProps) {
  const [place, setPlace] = useState<Place | null>(null);

  if (!audit) {
    return onStart ? (
      <UxAuditStart {...start} onStart={onStart} />
    ) : (
      <FormattedMessage {...messages.noAuditYet} />
    );
  }

  const here = place?.auditId === audit.id ? place : null;
  const go = (next: Partial<Place>) =>
    setPlace({
      auditId: audit.id,
      screen: "report",
      addsCheckout: false,
      tab: here?.tab ?? "overview",
      findingId: null,
      ...next,
    });

  if (here?.screen === "start" && onStart) {
    return (
      <UxAuditStart
        {...start}
        initialSiteVerified={audit.siteVerified}
        initialIncludesCheckout={here.addsCheckout || audit.includesCheckout}
        initialRepeatsWeekly={audit.nextRunAt !== null}
        onStart={onStart}
      />
    );
  }

  const unfinished = audit.markets.some(({ status }) => status.code !== "checked");
  if (audit.status === "running" || (unfinished && !here)) {
    return (
      <UxAuditProgress
        audit={audit}
        onCancel={onCancel ? () => onCancel(audit.id) : undefined}
        onShowReport={() => go({})}
        onRunAudit={onStart ? () => go({ screen: "start" }) : undefined}
        onShowHowToAllow={onShowHowToAllow}
        onRetryMarket={onRetryMarket}
      />
    );
  }

  const open = audit.markets
    .flatMap(({ market, findings }) => findings.map((finding) => ({ market, finding })))
    .find(({ finding }) => finding.id === here?.findingId);
  if (open) {
    return (
      <ProblemPage
        key={open.finding.id}
        shown={open}
        auditedAt={audit.finishedAt}
        onBack={() => go({ tab: "problems" })}
        onCreateIssue={onCreateIssue}
        onDismiss={onDismiss}
        onRestore={onRestore}
        onCheckAgain={onCheckAgain}
      />
    );
  }

  return (
    <UxAuditReport
      audit={audit}
      tab={here?.tab ?? "overview"}
      onTabChange={(tab) => go({ tab })}
      onOpenFinding={(findingId) => go({ findingId })}
      onRunAudit={onStart ? () => go({ screen: "start" }) : undefined}
      onShowUnfinished={() => setPlace(null)}
      onCreateIssue={onCreateIssue}
      onAddNumbers={onAddNumbers}
      onAddCheckout={
        onStart && audit.siteVerified && !audit.includesCheckout
          ? () => go({ screen: "start", addsCheckout: true })
          : undefined
      }
      onRepeatChange={onRepeatChange}
      technicalChecks={technicalChecks}
    />
  );
}
