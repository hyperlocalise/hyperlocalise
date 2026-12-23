"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { groupMessages as m } from "./content-editor-groups.messages";

/** Marks a grouped row whose translation is saved to several identical strings. */
export function ContentEditorOccurrenceBadge({
  count,
  divergent = false,
}: {
  count: number;
  /** The occurrences do not share one translation in the current locale. */
  divergent?: boolean;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(divergent ? m.occurrencesDivergent : m.occurrences, { count });
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge
            variant={divergent ? "warning" : "secondary"}
            aria-label={label}
            size="sm"
            font="mono"
            weight="regular"
          />
        }
      >
        <FormattedMessage {...m.occurrenceBadge} values={{ count }} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
