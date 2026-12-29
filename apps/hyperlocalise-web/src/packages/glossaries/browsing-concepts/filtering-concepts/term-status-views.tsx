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
import type { IntlShape } from "react-intl";

import type { ViewToolbarViewItem } from "@/components/ui/view-toolbar";
import {
  glossaryTermUsageStatusValues,
  type GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary-term-properties";
import {
  TermUsageDot,
  usageStatusMessages,
} from "@/packages/glossaries/describing-terms/term-usage-status";

import type { ConceptUsageStatus } from "../concept-list-store";
import { glossaryConceptListMessages as messages } from "../glossary-concept-list.messages";

export const ALL_TERM_STATUSES = "all";

/** A view for each term status, with its color and how many concepts have it. */
export function termStatusViews(
  intl: IntlShape,
  {
    active,
    total,
    counts,
  }: {
    active: ConceptUsageStatus;
    total: number;
    counts: Partial<Record<GlossaryTermUsageStatus, number>>;
  },
): ViewToolbarViewItem[] {
  const label = (name: string, count: number) =>
    intl.formatMessage(messages.viewCount, { label: name, count: intl.formatNumber(count) });
  const all = intl.formatMessage(messages.allStatuses);
  return [
    {
      id: ALL_TERM_STATUSES,
      kind: "system",
      // `total` counts the concepts the list shows, which a status narrows: it is the count of all
      // statuses only while none is picked.
      label: active === "" ? label(all, total) : all,
    },
    ...glossaryTermUsageStatusValues.map((status) => ({
      id: status,
      kind: "system" as const,
      label: label(intl.formatMessage(usageStatusMessages[status]), counts[status] ?? 0),
      icon: <TermUsageDot status={status} size="medium" />,
    })),
  ];
}
