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
import { ScalesIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { experimentWordsMessages } from "./experiment-words.messages";

/** Beside the name of the version that the others are compared with. */
export function ControlMark() {
  return (
    <Text size="small" tone="subtle">
      <Row tagName="span" spacing="0.5u" alignY="center">
        <ScalesIcon aria-hidden />
        <FormattedMessage {...experimentWordsMessages.controlBadge} />
      </Row>
    </Text>
  );
}
