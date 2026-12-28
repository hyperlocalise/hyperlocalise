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
import { AtIcon } from "@phosphor-icons/react";
import type { Editor } from "@tiptap/core";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { mentioningMessages } from "./mentioning.messages";

/** Writes an @, which opens the list of people, for someone who doesn't know that typing it does. */
export function MentionButton({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  const intl = useIntl();
  const label = intl.formatMessage(mentioningMessages.mentionSomeone);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-compact"
            tone="muted"
            aria-label={label}
            disabled={disabled}
            onClick={() => {
              const { $from } = editor.state.selection;
              const before = $from.parent.textBetween(0, $from.parentOffset, undefined, " ");
              // The list opens only after a space or at the start of a line.
              const text = before === "" || before.endsWith(" ") ? "@" : " @";
              editor.chain().focus().insertContent(text).run();
            }}
          >
            <AtIcon className="size-4" />
          </Button>
        }
      />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
