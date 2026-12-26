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

import { Button } from "@/components/ui/button";

import { FindingSheet } from "./reading-results/finding-sheet";
import type { UxAudit, UxAuditMarketFinding } from "./ux-audit";
import { UxAuditFindings } from "./reading-results/ux-audit-findings";
import { UxAuditProgress } from "./following-checks/ux-audit-progress";
import { UxAuditResults } from "./reading-results/ux-audit-results";
import { UxAuditStart, type UxAuditStartProps } from "./starting-checks/ux-audit-start";
import { uxAuditMessages as messages } from "./ux-audit.messages";

export type UxAuditViewProps = Omit<UxAuditStartProps, "onStart"> & {
  /** The latest audit, or null when there is none yet. */
  audit: UxAudit | null;
  /** Left out for people who may not run an audit. Done once the new audit is in `audit`. */
  onStart?: UxAuditStartProps["onStart"];
  onCancel?: (auditId: string) => Promise<unknown>;
  onVerifySite?: () => void;
};

/** A workspace's UX audit: the start, the markets while they are checked, or what was found. */
export function UxAuditView({
  audit,
  onStart,
  onCancel,
  onVerifySite,
  ...start
}: UxAuditViewProps) {
  // Each one belongs to one audit, so a new audit starts on its own first screen.
  const [startsAfter, setStartsAfter] = useState<string | null>(null);
  const [findingsOf, setFindingsOf] = useState<string | null>(null);
  const [shown, setShown] = useState<UxAuditMarketFinding | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  if (audit?.status === "running") {
    return (
      <UxAuditProgress audit={audit} onCancel={onCancel ? () => onCancel(audit.id) : undefined} />
    );
  }
  if (onStart && (!audit || startsAfter === audit.id)) {
    return <UxAuditStart {...start} onStart={onStart} />;
  }
  if (!audit) return <FormattedMessage {...messages.noAuditYet} />;

  const openFinding = (finding: UxAuditMarketFinding) => {
    setShown(finding);
    setIsOpen(true);
  };
  return (
    <>
      {findingsOf === audit.id ? (
        <UxAuditFindings
          audit={audit}
          onOpenFinding={openFinding}
          onBack={() => setFindingsOf(null)}
        />
      ) : (
        <UxAuditResults
          audit={audit}
          onOpenFinding={openFinding}
          onShowFindings={() => setFindingsOf(audit.id)}
          onVerifySite={onVerifySite}
          startAgain={
            onStart ? (
              <Button variant="outline" onClick={() => setStartsAfter(audit.id)}>
                <FormattedMessage {...messages.startAgain} />
              </Button>
            ) : undefined
          }
        />
      )}
      <FindingSheet shown={shown} open={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}
