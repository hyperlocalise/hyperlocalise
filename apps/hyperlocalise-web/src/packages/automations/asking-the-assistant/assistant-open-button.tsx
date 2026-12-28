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

import { Button } from "@/components/ui/button";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { ShortcutHintAnchor } from "@/packages/automations/editing-automations/automation-shortcut-hint";

import { askingTheAssistantMessages as messages } from "./asking-the-assistant.messages";

/**
 * Opens and closes the assistant from the form. Outlined in the primary colour with a faint glow,
 * so that the one control for a whole conversation is not missed among the section labels and
 * still does not pass for the page's main action.
 */
export function AssistantOpenButton({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ShortcutHintAnchor shortcut="assistant">
      <Button
        type="button"
        variant="outline"
        size="xs"
        aria-pressed={open}
        data-active=""
        onClick={() => onOpenChange(!open)}
      >
        {/* oxlint-disable-next-line hyperlocalise/ai-button-cost -- It opens the assistant. */}
        <UnicornIcon />
        <FormattedMessage {...messages.openButton} />
      </Button>
    </ShortcutHintAnchor>
  );
}
