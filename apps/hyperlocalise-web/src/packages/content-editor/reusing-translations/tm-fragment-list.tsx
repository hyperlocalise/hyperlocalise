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
import { contentLang } from "@/lib/i18n/content-language";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { insertTextIntoActiveContentEditorTarget } from "@/packages/content-editor/inserting-characters/target-insert";
import { ContentEditorTmNeedsReviewBadge } from "./tm-needs-review-badge";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { formatInternalMarkupForDisplay } from "@/packages/strings/showing-messages/internal-markup";
import { tmMatchesMessages as messages } from "./tm-matches.messages";
import type { ContentEditorTranslationMemoryFragment } from "@/packages/strings/describing-strings/string-types";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";

/** Translations of parts of the string, in its order, to put into the target one by one. */
export function ContentEditorTmFragmentList({
  fragments,
  onInsert,
  sourceLocale,
  targetLocale,
}: {
  /** The languages of the string and of its translation. */
  sourceLocale?: string;
  targetLocale?: string;
  fragments: ContentEditorTranslationMemoryFragment[];
  /** Adds text at the end when no target field is open. Left out where the string can't be edited. */
  onInsert?: (text: string) => void;
}) {
  const intl = useIntl();
  const title = intl.formatMessage(messages.tmFragmentsTitle);

  return (
    <Box tagName="section" border="top" aria-label={title} data-testid="tm-fragments">
      <Box paddingX="1.5u" paddingTop="1u">
        <Text size="xsmall" weight="medium" tone="subtle">
          {title}
        </Text>
      </Box>
      <List variant="divided">
        {fragments.map((fragment) => {
          const source = formatInternalMarkupForDisplay(fragment.sourceText);
          return (
            <Box key={fragment.id} tagName="li" paddingX="1.5u" paddingY="1u">
              <Columns spacing="1.5u" alignY="start">
                <Column width="fluid">
                  <Rows spacing="0.25u" align="start">
                    <Text
                      size="small"
                      tone="content"
                      wrapStyle="pretty"
                      breakBehavior="anywhere"
                      dir="auto"
                      lang={contentLang(targetLocale)}
                    >
                      <MessageText text={fragment.targetText} />
                    </Text>
                    <Text
                      size="xsmall"
                      tone="subtle"
                      wrapStyle="pretty"
                      breakBehavior="anywhere"
                      dir="auto"
                      lang={contentLang(sourceLocale)}
                    >
                      <MessageText text={fragment.sourceText} />
                    </Text>
                    {fragment.needsReview ? <ContentEditorTmNeedsReviewBadge /> : null}
                  </Rows>
                </Column>
                {onInsert ? (
                  <Column width="content">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      aria-label={intl.formatMessage(messages.tmFragmentInsertAria, {
                        part: source,
                      })}
                      onClick={() => {
                        // At the cursor in the target field when there is one, else at the end.
                        if (!insertTextIntoActiveContentEditorTarget(fragment.targetText)) {
                          onInsert(fragment.targetText);
                        }
                      }}
                    >
                      <PlusIcon />
                      <FormattedMessage {...messages.tmFragmentInsert} />
                    </Button>
                  </Column>
                ) : null}
              </Columns>
            </Box>
          );
        })}
      </List>
    </Box>
  );
}
