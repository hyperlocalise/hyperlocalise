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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  glossaryTermUsageStatusValues,
  type GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary-term-properties";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { cn } from "@/lib/primitives/cn";

import {
  TermUsageDot,
  usageStatusMessages,
} from "@/packages/glossaries/describing-terms/term-usage-status";
import { glossaryConceptListMessages as messages } from "../glossary-concept-list.messages";

/** Deprecated and forbidden terms are the ones QA flags, so they stand out. */
const flaggedChipLook = {
  deprecated: { variant: "outline", tone: "warning" },
  forbidden: { variant: "destructive" },
} as const;

export function GlossaryTermStatusChips({
  active,
  total,
  counts,
  showClear,
  onSelect,
  onClear,
}: {
  active: "" | GlossaryTermUsageStatus;
  total: number;
  counts: Partial<Record<GlossaryTermUsageStatus, number>>;
  showClear: boolean;
  onSelect: (status: "" | GlossaryTermUsageStatus) => void;
  onClear: () => void;
}) {
  const intl = useIntl();
  return (
    <Row
      role="group"
      aria-label={intl.formatMessage(messages.termStatusLabel)}
      spacing="1u"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
    >
      {/* `total` counts the concepts the list shows, which a status narrows: it is the
          count of all statuses only while none is picked. */}
      <StatusChip
        pressed={active === ""}
        onClick={() => onSelect("")}
        count={active === "" ? total : undefined}
      >
        <FormattedMessage {...messages.allStatuses} />
      </StatusChip>
      {glossaryTermUsageStatusValues.map((status) => (
        <StatusChip
          key={status}
          pressed={active === status}
          flaggedLook={
            status === "deprecated" || status === "forbidden" ? flaggedChipLook[status] : undefined
          }
          onClick={() => onSelect(active === status ? "" : status)}
          count={counts[status] ?? 0}
        >
          <TermUsageDot status={status} size="medium" />
          {intl.formatMessage(usageStatusMessages[status])}
        </StatusChip>
      ))}
      {showClear ? (
        <Button type="button" variant="link" size="xs" tone="muted" onClick={onClear}>
          <FormattedMessage {...messages.clearFilters} />
        </Button>
      ) : null}
    </Row>
  );
}

function StatusChip({
  pressed,
  count,
  flaggedLook,
  onClick,
  children,
}: {
  pressed: boolean;
  /** Left out when it is not known. */
  count?: number;
  flaggedLook?: (typeof flaggedChipLook)[keyof typeof flaggedChipLook];
  onClick: () => void;
  children: ReactNode;
}) {
  // Deprecated and forbidden chips keep their warning colour whenever they hold
  // terms, so people notice them before filtering.
  const flagged = Boolean(flaggedLook) && (count ?? 0) > 0;
  return (
    <Button
      type="button"
      variant="pill"
      size="compact"
      shape="pill"
      aria-pressed={pressed}
      onClick={onClick}
      {...(flagged ? flaggedLook : null)}
    >
      {children}
      {count === undefined ? null : (
        <span className={cn("tabular-nums", !flagged && "text-muted-foreground")}>{count}</span>
      )}
    </Button>
  );
}
