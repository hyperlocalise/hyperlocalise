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
import { isGlossaryTextField } from "./glossary-activity";
import { ChangedText } from "@/components/ui/changed-text";
import { Badge } from "@/components/ui/badge";
import { FormattedMessage, useIntl } from "react-intl";

import type { GlossaryHistoryCategory } from "@/lib/go-svc/go-svc-client.types";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";

import {
  CATEGORY_BADGES,
  glossaryFieldLabel,
  glossaryFieldValue,
  type GlossaryHistoryChange,
} from "./glossary-activity";

export function GlossaryCategoryBadge({ category }: { category: string | undefined }) {
  const badge = category ? CATEGORY_BADGES[category as GlossaryHistoryCategory] : undefined;
  if (!badge) return null;
  return (
    <Badge intent={badge.intent} appearance="muted">
      <FormattedMessage {...badge.message} />
    </Badge>
  );
}

/** What a history event changed, field by field, old value to new value. */
export function GlossaryChangeList({ changes }: { changes: GlossaryHistoryChange[] }) {
  const intl = useIntl();
  // A new or deleted record lists every field; the empty ones say nothing.
  const visible = changes.filter(({ before, after }) => !isBlank(before) || !isBlank(after));
  if (visible.length === 0) return null;
  return (
    <DescriptionList labelWidth="wide" frame="muted">
      {visible.map(({ field, before, after }) => (
        <DescriptionItem
          key={field}
          label={
            <span className="inline-block first-letter:uppercase">
              {glossaryFieldLabel(field, intl)}
            </span>
          }
        >
          <bdi className="wrap-anywhere">
            <ChangedText
              before={isBlank(before) ? null : glossaryFieldValue(field, before, intl)}
              after={isBlank(after) ? null : glossaryFieldValue(field, after, intl)}
              whole={!isGlossaryTextField(field, before, after)}
            />
          </bdi>
        </DescriptionItem>
      ))}
    </DescriptionList>
  );
}

function isBlank(value: unknown) {
  return (
    value === null ||
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}
