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
import { isGlossaryTextField } from "../glossary-changes";
import { ChangedText } from "@/components/ui/changed-text";
import { CaretDownIcon } from "@phosphor-icons/react";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Rows } from "@/components/ui/layout/rows";
import { FormattedMessage, useIntl } from "react-intl";

import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";

import {
  CATEGORY_BADGES,
  glossaryFieldLabel,
  glossaryFieldValue,
  type GlossaryHistoryCategory,
  type GlossaryHistoryChange,
} from "../glossary-changes";
import { glossaryActivityMessages as messages } from "../glossary-changes.messages";

export function GlossaryCategoryBadge({ category }: { category: string | undefined }) {
  const badge = category ? CATEGORY_BADGES[category as GlossaryHistoryCategory] : undefined;
  if (!badge) return null;
  return (
    <Badge intent={badge.intent} appearance="muted">
      <FormattedMessage {...badge.message} />
    </Badge>
  );
}

/** How many fields of a change show before the rest is folded away. */
const FIELDS_SHOWN = 4;

/** What a history event changed, field by field, old value to new value. */
export function GlossaryChangeList({ changes }: { changes: GlossaryHistoryChange[] }) {
  // A new or deleted record lists every field; the empty ones say nothing.
  const visible = changes.filter(({ before, after }) => !isBlank(before) || !isBlank(after));
  if (visible.length === 0) return null;
  const shown = visible.length <= FIELDS_SHOWN + 1 ? visible : visible.slice(0, FIELDS_SHOWN);
  const rest = visible.slice(shown.length);
  return (
    <Rows spacing="1u">
      <Fields changes={shown} />
      {rest.length > 0 ? (
        <Collapsible>
          <CollapsibleTrigger variant="text" size="xsmall">
            <FormattedMessage {...messages.moreFields} values={{ count: rest.length }} />
            <CaretDownIcon aria-hidden className="size-3.5 group-aria-expanded:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent paddingTop="1u">
            <Fields changes={rest} />
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </Rows>
  );
}

function Fields({ changes }: { changes: GlossaryHistoryChange[] }) {
  const intl = useIntl();
  return (
    <DescriptionList labelWidth="wide" frame="muted">
      {changes.map(({ field, before, after }) => (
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
