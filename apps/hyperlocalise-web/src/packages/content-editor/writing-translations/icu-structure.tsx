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

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { messageChipTones } from "@/components/ui/message-chip";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import type { ContentEditorIcuBlockSummary } from "@/packages/strings/showing-messages/message-format";

import { contentEditorTargetEditorMessages } from "./translation-field.messages";

/** The plurals and choices in an ICU message, with their options. */
export function ContentEditorIcuStructureSummary({
  blocks,
}: {
  blocks: ContentEditorIcuBlockSummary[];
}) {
  if (blocks.length === 0) {
    return null;
  }

  return (
    <Box
      borderRadius="panel"
      border="standard"
      background="muted"
      paddingX="1.5u"
      paddingY="1u"
      display="flex"
      flexDirection="column"
      spacing="1u"
    >
      <Text size="xsmall" weight="medium" tone="subtle">
        <FormattedMessage {...contentEditorTargetEditorMessages.icuStructure} />
      </Text>
      <List spacing="1u">
        {blocks.map((block) => (
          <Rows tagName="li" key={block.id} spacing="0.5u">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-muted-foreground">
              <FormattedMessage
                {...contentEditorTargetEditorMessages.icuBlockSummary}
                values={{
                  arg: (
                    <span
                      className={cn(
                        "rounded-md border px-1.5 py-0.5 text-foreground",
                        messageChipTones.form,
                      )}
                    >
                      {block.arg}
                    </span>
                  ),
                  type: block.type,
                }}
              />
            </div>
            <Row spacing="0.5u" wrap="wrap" constrainChildren={false}>
              {block.options.map((option) => (
                <Box
                  tagName="span"
                  key={option}
                  borderRadius="standard"
                  border="standard"
                  background="canvas"
                  paddingX="1u"
                  paddingY="0.25u"
                  display="flex"
                >
                  <Text tagName="span" font="mono" size="xxsmall" tone="subtlest">
                    {option}
                  </Text>
                </Box>
              ))}
            </Row>
          </Rows>
        ))}
      </List>
    </Box>
  );
}
