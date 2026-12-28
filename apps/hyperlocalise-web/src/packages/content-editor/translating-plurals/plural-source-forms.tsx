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
import { useMemo, useRef } from "react";
import { useIntl } from "react-intl";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import {
  parsePluralMessage,
  pluralFormsFor,
} from "@/packages/strings/showing-messages/plural-forms";

import {
  PluralFormKey,
  PluralFormLine,
  PluralFormLines,
  PluralFormText,
  useLevelPluralLines,
} from "./showing-forms/plural-forms-condensed";
import { contentEditorPluralFormsMessages as messages } from "./plural-forms.messages";

/**
 * The source cell's half of a condensed plural: one line per target form with the source
 * text it translates. Null when the source is not a lone plural.
 */
export function ContentEditorPluralSourceForms({
  sourceText,
  messageFormat,
  locale,
  className,
}: {
  sourceText: string;
  messageFormat?: string | null;
  locale: string;
  className?: string;
}) {
  const intl = useIntl();
  const listRef = useRef<HTMLOListElement>(null);
  useLevelPluralLines(listRef);
  const forms = useMemo(() => {
    const source = parsePluralMessage(sourceText, messageFormat);
    return source ? pluralFormsFor(source, locale) : null;
  }, [locale, messageFormat, sourceText]);
  if (!forms) {
    return null;
  }
  return (
    <PluralFormLines ref={listRef} className={className} data-slot="plural-source-forms">
      {forms.map((form) => (
        <Tooltip key={form.key} disabled={!form.sourceFromOther}>
          <TooltipTrigger render={<PluralFormLine side="source" formKey={form.key} />}>
            <PluralFormKey>{form.key}</PluralFormKey>
            <PluralFormText subtle={form.sourceFromOther}>
              <MessageText text={form.sourceText} />
            </PluralFormText>
          </TooltipTrigger>
          <TooltipContent>
            {form.sourceFromOther
              ? intl.formatMessage(messages.sourceFromOther, { form: form.key })
              : undefined}
          </TooltipContent>
        </Tooltip>
      ))}
    </PluralFormLines>
  );
}
