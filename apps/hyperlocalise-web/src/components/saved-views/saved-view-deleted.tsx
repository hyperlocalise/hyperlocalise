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
import { useIntl } from "react-intl";
import { CheckCircleIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { savedViewsMessages as messages } from "./saved-views.messages";

/** Takes the place of a saved view that was just deleted, with the way back. */
export function SavedViewDeleted({ name, onUndo }: { name: string; onUndo: () => void }) {
  const intl = useIntl();
  return (
    <Row spacing="0.5u" alignY="center" width="auto" minWidth="0">
      <CheckCircleIcon weight="fill" className="size-3.5 shrink-0 text-success" aria-hidden />
      <Text size="xsmall" weight="medium" lineClamp={1} breakBehavior="anywhere">
        {intl.formatMessage(messages.deleted, { name })}
      </Text>
      <Button type="button" variant="outline" size="compact" shape="pill" onClick={onUndo}>
        {intl.formatMessage(messages.undo)}
      </Button>
    </Row>
  );
}
