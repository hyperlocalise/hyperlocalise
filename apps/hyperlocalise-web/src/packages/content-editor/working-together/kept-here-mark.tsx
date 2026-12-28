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
import { CloudArrowUpIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { contentEditorKeptHereMessages as messages } from "./kept-here-mark.messages";

/**
 * On a string with an edit that waits for the connection. The sign in the app's header counts them,
 * and this shows which they are.
 */
export function ContentEditorKeptHereMark() {
  const intl = useIntl();
  return (
    <Text tagName="span" tone="warn" size="inherit">
      <CloudArrowUpIcon weight="fill" className="size-4" aria-hidden />
      <VisuallyHidden>{intl.formatMessage(messages.keptHere)}</VisuallyHidden>
    </Text>
  );
}
