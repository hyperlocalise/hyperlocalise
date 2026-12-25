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
import { FormattedMessage } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Row } from "@/components/ui/layout/row";

import type { TermDraft } from "../store/glossary-concept-detail-store";
import { glossarySettingsPanelMessages as messages } from "@/packages/glossaries/editing-glossaries/glossary-settings-panel.messages";

type TermMatching = Pick<TermDraft, "caseSensitive" | "includeWordForms">;

/** How one term is matched in text. A new term shows the glossary's defaults until changed. */
export function GlossaryTermMatchingFields({
  value,
  defaults,
  disabled,
  onChange,
}: {
  value: TermMatching;
  defaults: { caseSensitive: boolean; includeWordForms: boolean };
  disabled: boolean;
  onChange: (patch: Partial<TermMatching>) => void;
}) {
  return (
    <Row
      spacing="3u"
      spacingY="1u"
      wrap="wrap"
      constrainChildren={false}
      textSize="small"
      width="auto"
    >
      <label className="flex items-center gap-2">
        <Checkbox
          checked={value.includeWordForms ?? defaults.includeWordForms}
          disabled={disabled}
          onCheckedChange={(checked) => onChange({ includeWordForms: Boolean(checked) })}
        />
        <FormattedMessage {...messages.wordForms} />
      </label>
      <label className="flex items-center gap-2">
        <Checkbox
          checked={value.caseSensitive ?? defaults.caseSensitive}
          disabled={disabled}
          onCheckedChange={(checked) => onChange({ caseSensitive: Boolean(checked) })}
        />
        <FormattedMessage {...messages.caseSensitive} />
      </label>
    </Row>
  );
}
