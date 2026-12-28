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
import type { MessageDescriptor } from "react-intl";
import { FormattedMessage, useIntl } from "react-intl";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { Button } from "@/components/ui/button";
import { ChangedText } from "@/components/ui/changed-text";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { contentLang } from "@/lib/i18n/content-language";

import { askAgentMessages as messages } from "./ask-agent.messages";
import type { AgentWords } from "./use-agent-words";

/** Under a text the agent changed: its old and new words, and the choice between them. */
export function AgentWordChange({
  words,
  id,
  number,
  locale,
  disabled,
}: {
  words: AgentWords;
  /** The text. Nothing shows when the agent left it alone. */
  id: string;
  number: number;
  locale: string;
  disabled: boolean;
}) {
  const intl = useIntl();
  const change = words.changes.find((each) => each.id === id);
  if (!change) return null;
  const button = (label: MessageDescriptor, onClick: () => void, isMain = false) => (
    <Button
      size="xs"
      variant={isMain ? "outline" : "ghost"}
      disabled={disabled}
      aria-label={intl.formatMessage(messages.forText, {
        action: intl.formatMessage(label),
        number,
      })}
      onClick={onClick}
    >
      <FormattedMessage {...label} />
    </Button>
  );
  return (
    <Box paddingX="1u" entrance="fade">
      <Rows spacing="0.5u">
        <Row spacing="0.5u" alignY="center">
          <UnicornIcon aria-hidden className="size-3.5 shrink-0" />
          <Text size="xsmall" weight="medium">
            <FormattedMessage {...(change.isOffered ? messages.offered : messages.byAgent)} />
          </Text>
        </Row>
        <Text size="small" lang={contentLang(locale)} dir="auto">
          <ChangedText before={change.before} after={change.after} locale={locale} />
        </Text>
        <Row spacing="0.5u" width="auto" constrainChildren={false}>
          {change.isOffered
            ? button(messages.use, () => words.use(change), true)
            : button(messages.keep, () => words.close(id), true)}
          {change.isOffered
            ? button(messages.dismiss, () => words.close(id))
            : button(messages.undo, () => words.undo(change))}
        </Row>
      </Rows>
    </Box>
  );
}
